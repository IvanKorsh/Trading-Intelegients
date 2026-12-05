import json
from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import desc

from backend.models.trade import TradingIdea, Execution
from backend.models.catalogs import Strategy
from backend.schemas.ai import MentorChatRequest, MentorChatResponse, ReferencedEntity
from backend.ai.adapter import ai_adapter
from backend.ai.prompt_guard import wrap_untrusted_context, sanitize_user_text

def chat_with_mentor(
    db: Session,
    request: MentorChatRequest
) -> MentorChatResponse:
    user_msg = sanitize_user_text(request.message)

    # 1. Identify relevant Trading Ideas / Strategies for context
    referenced_entities: List[ReferencedEntity] = []
    context_ideas = []

    if request.idea_id:
        idea = db.query(TradingIdea).filter(TradingIdea.id == request.idea_id).first()
        if idea:
            referenced_entities.append(
                ReferencedEntity(
                    entity_type="idea",
                    id=idea.id,
                    title=f"{idea.instrument} · {idea.title or 'Торгова ідея'}",
                    subtitle=f"Status: {idea.status}"
                )
            )
            context_ideas.append(idea)
    elif request.strategy_id:
        strat = db.query(Strategy).filter(Strategy.id == request.strategy_id).first()
        if strat:
            referenced_entities.append(
                ReferencedEntity(
                    entity_type="strategy",
                    id=strat.id,
                    title=f"Стратегія: {strat.name}",
                    subtitle=strat.target_sessions or ""
                )
            )
    else:
        # Search recent closed ideas filtered by trade_source
        from backend.services.provenance_service import get_idea_ids_for_source
        target_ids = get_idea_ids_for_source(db, request.trade_source or "native")
        q = db.query(TradingIdea).filter(TradingIdea.status.in_(["closed", "in_progress"]))
        if target_ids is not None:
            q = q.filter(TradingIdea.id.in_(target_ids))
        recent_ideas = q.order_by(desc(TradingIdea.created_at)).limit(5).all()
        for i in recent_ideas:
            context_ideas.append(i)
            if len(referenced_entities) < 3:
                referenced_entities.append(
                    ReferencedEntity(
                        entity_type="idea",
                        id=i.id,
                        title=f"{i.instrument} (ID #{i.id})",
                        subtitle=i.title or f"{len(i.executions)} виконань"
                    )
                )

    # Context snippet
    context_summary = []
    for ci in context_ideas[:5]:
        ex_info = []
        for e in ci.executions[:2]:
            ex_info.append(f"Ex#{e.id}: {e.direction} R={e.realized_r} Res={e.result} Disc={e.discipline_entry}/{e.discipline_management}/{e.discipline_exit}")
        context_summary.append(f"Idea #{ci.id} [{ci.instrument}]: " + "; ".join(ex_info))

    # 2. Inject Continuous Trading Intelligence Profile Memory
    from backend.services.continuous_intelligence_service import get_continuous_profile
    profile = get_continuous_profile(db, trade_source=request.trade_source or "native")
    trends = profile.get("trend_comparison", {})

    memory_lines = [
        f"Cumulative Profile Summary: {profile.get('summary', 'Немає даних')}",
        f"Analyzed Trades: {profile.get('total_trades_analyzed', 0)}, Executions: {profile.get('total_executions_analyzed', 0)}",
        f"Rolling 10 Plan Adherence: {trends.get('rolling_10', {}).get('plan_adherence_pct')}% (Winrate: {trends.get('rolling_10', {}).get('winrate')}%, BE Rate: {trends.get('rolling_10', {}).get('premature_be_rate')}%)",
        f"Rolling 20 Plan Adherence: {trends.get('rolling_20', {}).get('plan_adherence_pct')}% (Expectancy: {trends.get('rolling_20', {}).get('expectancy_r')}R)",
        f"Rolling 50 Plan Adherence: {trends.get('rolling_50', {}).get('plan_adherence_pct')}% (Trajectory: {trends.get('discipline_trajectory', 'stable')})",
    ]

    patterns = profile.get("behavioral_patterns", [])
    if patterns:
        p_strs = [f"• {p['name']} ({p['type']}, {p['recurrence_count']}x, trend: {p.get('trend')})" for p in patterns[:3]]
        memory_lines.append("Confirmed Behavioral Patterns:\n" + "\n".join(p_strs))

    errors = profile.get("recurring_errors", [])
    if errors:
        e_strs = [f"• {e['title']} ({e.get('occurrences', 1)}x) -> {e.get('recommendation', '')}" for e in errors[:3]]
        memory_lines.append("Recurring Process Errors:\n" + "\n".join(e_strs))

    priorities = profile.get("actionable_priorities", [])
    if priorities:
        memory_lines.append("Actionable Priorities:\n" + "\n".join([f"1. {p}" for p in priorities[:2]]))

    profile_memory_text = "\n".join(memory_lines)

    language = request.language or "uk"
    is_en = (language == "en")
    lang_name = "English" if is_en else "Ukrainian"

    system_prompt = (
        "You are the AI Trading Mentor in Trading Intelligence V2 — a stoic, quantitative trading mentor and psychologist.\n"
        "Your mission is to help the trader develop elite execution discipline, emotional neutrality, and systematic thinking.\n"
        "CORE RULES:\n"
        "1. STRICTLY FORBIDDEN: NEVER provide buy/sell signals, market predictions, price targets, or financial advice.\n"
        "2. Ground your coaching in the trader's actual journal profile memory, discipline statistics, and verified errors.\n"
        "3. Emphasize that variance is normal, and process discipline matters far more than single-trade outcome.\n"
        "4. Quote concrete rolling metrics (Rolling 10/20/50), confirmed recurring errors, or actionable priorities when relevant.\n"
        f"5. Respond in clear, professional {lang_name} language (preserve standard trading acronyms like RR, BE, SL, TP, FVG, Execution)."
    )

    messages = [{"role": "system", "content": system_prompt}]

    # Include recent history (last 4 messages)
    for h in request.history[-4:]:
        messages.append({"role": h.role, "content": sanitize_user_text(h.content)})

    user_content = (
        f"{user_msg}\n\n"
        f"[Persistent Trading Profile & Memory]:\n{profile_memory_text}\n\n"
        f"[Recent Journal Ideas Context]:\n" + "\n".join(context_summary)
    )
    messages.append({"role": "user", "content": user_content})

    # Mock Generator for testing/offline
    def generate_mock_mentor_reply() -> str:
        msg_lower = user_msg.lower()
        if is_en:
            if "mistake" in msg_lower or "frequent" in msg_lower or "error" in msg_lower:
                err_text = ""
                if errors:
                    err_text = f" Chief among them is '{errors[0]['title']}' (detected {errors[0].get('occurrences', 1)} times)."
                return (
                    f"According to your trading profile, the primary pressure points relate to trade management.{err_text} "
                    f"When price moves into profit, there is an impulse to close early or shift stop loss to break-even before strategy confirmation. "
                    f"Focus on managing positions strictly according to your written rules."
                )
            elif "be" in msg_lower or "break-even" in msg_lower:
                be_rate_10 = trends.get("rolling_10", {}).get("premature_be_rate", 0)
                return (
                    f"Analysis of break-even frequency reveals: in the rolling 10 window, BE rate is {be_rate_10}%. "
                    f"Excessive BE activation erodes long-term expectancy. Recommended rule: do not move stop to BE before price reaches at least 1.5R."
                )
            else:
                return (
                    f"Hello! I am your AI Trading Mentor in Trading Intelligence V2. My guidance is grounded in your persistent trading profile "
                    f"({profile.get('total_trades_analyzed', 0)} analyzed setups) and objective rolling metrics. "
                    f"I can analyze recurring mistakes, break-even dynamics, or help you establish a single high-leverage process focus."
                )
        else:
            if "помилк" in msg_lower or "частіш" in msg_lower or "порушу" in msg_lower:
                err_text = ""
                if errors:
                    err_text = f" Головна з них — «{errors[0]['title']}» (зафіксовано {errors[0].get('occurrences', 1)} разів)."
                return (
                    f"Згідно з вашим торговим профілем, найбільш повторювані точки напруги пов'язані з менеджментом позиції.{err_text} "
                    f"Коли ціна йде в плюс, виникає бажання закрити прибуток або змістити стоп у безубиток до формування підтвердження за правилами стратегії. "
                    f"Фокусуйтеся на супроводженні згідно з заздалегідь прописаним протоколом."
                )
            elif "be" in msg_lower or "безубит" in msg_lower or "перевод" in msg_lower:
                be_rate_10 = trends.get("rolling_10", {}).get("premature_be_rate", 0)
                return (
                    f"Аналіз частоти переведення позицій у безубиток показує: у rolling-вікні останніх 10 угод частка BE становить {be_rate_10}%. "
                    f"Якщо порівняти це з правилами вашої стратегії, надмірне використання BE 'з'їдає' математичне сподівання прибуткових угод. "
                    f"Рекомендоване правило: не переносити стоп у BE раніше, ніж ціна досягне щонайменше 1.5R."
                )
            elif "20 угод" in msg_lower or "змін" in msg_lower or "динамік" in msg_lower or "дисциплін" in msg_lower:
                r10 = trends.get("rolling_10", {}).get("plan_adherence_pct")
                r20 = trends.get("rolling_20", {}).get("plan_adherence_pct")
                r50 = trends.get("rolling_50", {}).get("plan_adherence_pct")
                traj = trends.get("discipline_trajectory", "stable")
                return (
                    f"Динаміка вашої дисципліни за rolling-періодами: "
                    f"останні 10 угод — {r10 or 'N/A'}% дотримання плану, останні 20 угод — {r20 or 'N/A'}%, останні 50 угод — {r50 or 'N/A'}%. "
                    f"Загальна траєкторія оцінюється як «{traj}». "
                    f"Ключовий фактор стабілізації — мінімізація спонтанних входів поза торговими сесіями."
                )
            elif "наступн" in msg_lower or "покращит" in msg_lower or "процес" in msg_lower or "пріоритет" in msg_lower:
                pri = priorities[0] if priorities else "Не переносити Stop Loss у BE раніше 1.5R"
                return (
                    f"Головний єдиний пріоритет для вашого наступного торгового періоду: «{pri}». "
                    f"Не намагайтеся виправити все одночасно. Сфокусуйтеся виключно на цьому правилі протягом наступних 15 угод, фіксуючи результат у Delayed Review."
                )
            else:
                return (
                    f"Вітаю! Я ваш AI Trading Mentor. Мій аналіз спирається на ваш збережений торговий профіль "
                    f"(проаналізовано {profile.get('total_trades_analyzed', 0)} угод) та об'єктивні rolling-метрики дисципліни. "
                    f"Я можу детально пояснити повторювані помилки, динаміку переходу в BE або сформулювати практичний фокус на наступні сесії."
                )

    ai_result = ai_adapter.execute_chat_completion(
        messages=messages,
        temperature=0.4,
        mock_response_generator=generate_mock_mentor_reply
    )

    suggested = [
        "What are my most frequent management mistakes?",
        "Have I decreased premature BE triggers?",
        "How has discipline evolved over the last 20 trades?",
        "What single process should I focus on next?",
    ] if is_en else [
        "Які помилки повторюються найчастіше?",
        "Чи став я рідше переводити позиції в BE?",
        "Як змінилася моя дисципліна за останні 20 угод?",
        "Який один процес варто покращити наступним?",
    ]

    return MentorChatResponse(
        reply=ai_result["content"],
        referenced_entities=referenced_entities,
        suggested_followups=suggested,
        language=language,
        tokens_used=ai_result["tokens_used"],
        estimated_cost_usd=ai_result["estimated_cost_usd"],
        provider=ai_result["provider"],
        model=ai_result["model"],
    )
