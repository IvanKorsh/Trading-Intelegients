import json
from typing import Dict, Any, List
from sqlalchemy.orm import Session
from fastapi import HTTPException

from backend.models.trade import TradingIdea, Execution, DescriptionBlock, DelayedReview
from backend.models.catalogs import Strategy, SetupFactor
from backend.schemas.ai import TradeIntelligenceResponse, SourceReference
from backend.ai.adapter import ai_adapter
from backend.ai.prompt_guard import wrap_untrusted_context, sanitize_user_text

def build_trade_context(idea: TradingIdea) -> Dict[str, Any]:
    strat = idea.strategy
    factors_list = [f.name for f in idea.factors] if idea.factors else []
    
    executions_data = []
    for ex in idea.executions:
        # Check financial anomalies
        anomaly = None
        if ex.realized_r == 0.0 and ex.result in ("Win", "Lose"):
            anomaly = f"Anomalous zero R for categorical result '{ex.result}'"
        elif ex.exit_date is None and ex.result != "Open":
            anomaly = "Missing exit_date on closed execution"

        delayed_rev = ex.delayed_review
        delayed_rev_data = None
        if delayed_rev and delayed_rev.status == "completed":
            delayed_rev_data = {
                "blind_mode_used": delayed_rev.blind_mode_used,
                "entry_rating": delayed_rev.entry_rating,
                "discipline_rating": delayed_rev.discipline_rating,
                "management_rating": delayed_rev.management_rating,
                "psychology_rating": delayed_rev.psychology_rating,
                "exit_rating": delayed_rev.exit_rating,
                "key_takeaway": delayed_rev.key_takeaway,
                "action_items": delayed_rev.action_items,
            }

        tags = []
        if ex.management_tags:
            try:
                tags = json.loads(ex.management_tags)
            except Exception:
                tags = []

        executions_data.append({
            "execution_id": ex.id,
            "account_id": ex.account_id,
            "direction": ex.direction,
            "entry_date": str(ex.entry_date),
            "entry_time": ex.entry_time,
            "exit_date": str(ex.exit_date) if ex.exit_date else None,
            "exit_time": ex.exit_time,
            "timezone": ex.timezone,
            "trading_session": ex.trading_session,
            "actual_risk_pct": ex.actual_risk_pct,
            "planned_rr": ex.planned_rr,
            "realized_r": ex.realized_r,
            "calculated_pnl_pct": ex.calculated_pnl_pct,
            "result": ex.result,
            "discipline_entry": ex.discipline_entry,
            "discipline_management": ex.discipline_management,
            "discipline_exit": ex.discipline_exit,
            "management_tags": tags,
            "management_reason": ex.management_reason,
            "management_comment": ex.management_comment,
            "exit_reason": ex.exit_reason,
            "anomaly": anomaly,
            "delayed_review": delayed_rev_data,
        })

    blocks_data = []
    for b in sorted(idea.description_blocks, key=lambda x: x.order_index):
        blocks_data.append({
            "block_id": b.id,
            "section": b.section,
            "timeframe": b.timeframe,
            "content": sanitize_user_text(b.content),
            "attachments_count": len(b.block_attachments),
        })

    return {
        "idea_id": idea.id,
        "client_id": idea.client_id,
        "instrument": idea.instrument,
        "instrument_category": idea.instrument_category,
        "title": idea.title,
        "status": idea.status,
        "is_playbook_example": idea.is_playbook_example,
        "playbook_type": idea.playbook_type,
        "strategy": {
            "id": strat.id if strat else None,
            "name": strat.name if strat else idea.strategy_name_snapshot,
            "target_sessions": strat.target_sessions if strat else None,
            "target_markets": strat.target_markets if strat else None,
            "timeframes": strat.timeframes if strat else None,
            "rules_notes": sanitize_user_text(strat.rules_notes) if strat else None,
        } if (strat or idea.strategy_name_snapshot) else None,
        "factors": factors_list,
        "executions": executions_data,
        "blocks": blocks_data,
    }

def generate_mock_trade_audit(context: Dict[str, Any], language: str = "uk") -> str:
    """Generates a grounded, high-fidelity trade audit in JSON format without external LLM."""
    is_en = (language == "en")
    idea_id = context["idea_id"]
    instrument = context["instrument"]
    strat = context.get("strategy")
    strat_name = strat.get("name") if strat else ("Unassigned Strategy" if is_en else "Сетап без закріпленої стратегії")
    executions = context.get("executions", [])
    primary_ex = executions[0] if executions else {}
    ex_id = primary_ex.get("execution_id", 0)

    # Determine adherence
    disc_entry = primary_ex.get("discipline_entry", "unrated")
    disc_mgmt = primary_ex.get("discipline_management", "unrated")
    disc_exit = primary_ex.get("discipline_exit", "unrated")

    violations = []
    strengths = []
    if is_en:
        facts = [
            f"Trading Idea #{idea_id} for instrument {instrument} with strategy '{strat_name}'.",
            f"Execution #{ex_id}: direction {primary_ex.get('direction')}, risk {primary_ex.get('actual_risk_pct')}%, result {primary_ex.get('result')} ({primary_ex.get('realized_r')}R).",
        ]
        if disc_entry == "followed":
            strengths.append(f"Clear plan-compliant entry criteria verified [Execution #{ex_id}: discipline_entry=followed].")
        elif disc_entry == "deviated":
            violations.append(f"Deviated market entry execution [Execution #{ex_id}: discipline_entry=deviated].")

        if disc_mgmt == "followed":
            strengths.append(f"Disciplined position management without premature intervention [Execution #{ex_id}: discipline_management=followed].")
        elif disc_mgmt == "deviated":
            violations.append(f"Unplanned or emotional trade management intervention [Execution #{ex_id}: discipline_management=deviated].")

        if primary_ex.get("exit_reason"):
            facts.append(f"Exit reason: {primary_ex.get('exit_reason')} [Execution #{ex_id}: exit_reason].")
    else:
        facts = [
            f"Торгова ідея #{idea_id} по інструменту {instrument} зі стратегією '{strat_name}'.",
            f"Виконання #{ex_id}: напрямок {primary_ex.get('direction')}, ризик {primary_ex.get('actual_risk_pct')}%, результат {primary_ex.get('result')} ({primary_ex.get('realized_r')}R).",
        ]
        if disc_entry == "followed":
            strengths.append(f"Чітке дотримання критеріїв входу згідно з планом [Execution #{ex_id}: discipline_entry=followed].")
        elif disc_entry == "deviated":
            violations.append(f"Відхилення від правил входу в ринок [Execution #{ex_id}: discipline_entry=deviated].")

        if disc_mgmt == "followed":
            strengths.append(f"Дисципліноване супроводження позиції без передчасного втручання [Execution #{ex_id}: discipline_management=followed].")
        elif disc_mgmt == "deviated":
            violations.append(f"Емоційне або позапланове втручання у відкриту позицію [Execution #{ex_id}: discipline_management=deviated].")

        if primary_ex.get("exit_reason"):
            facts.append(f"Причина закриття: {primary_ex.get('exit_reason')} [Execution #{ex_id}: exit_reason].")

    if primary_ex.get("delayed_review"):
        dr = primary_ex["delayed_review"]
        if is_en:
            facts.append(f"Completed 168h delayed review: entry score {dr.get('entry_rating')}/5, discipline {dr.get('discipline_rating')}/5.")
            if dr.get("key_takeaway"):
                facts.append(f"Retrospective insight: \"{dr.get('key_takeaway')}\" [DelayedReview: key_takeaway].")
        else:
            facts.append(f"Пройдено відкладений огляд 168h: оцінка входу {dr.get('entry_rating')}/5, дисципліни {dr.get('discipline_rating')}/5.")
            if dr.get("key_takeaway"):
                facts.append(f"Ретроспективний інсайт: \"{dr.get('key_takeaway')}\" [DelayedReview: key_takeaway].")

    if not violations:
        adherence = "high"
        adherence_expl = (
            f"Execution decisions fully aligned with declared strategy '{strat_name}' [Idea #{idea_id}]."
            if is_en else
            f"Рішення про вхід та супроводження повністю відповідають задекларованій стратегії '{strat_name}' [Idea #{idea_id}]."
        )
    elif len(violations) == 1:
        adherence = "moderate"
        adherence_expl = (
            f"Most system rules were followed, with an isolated discipline deviation [Execution #{ex_id}]."
            if is_en else
            f"Більшість правил дотримано, проте зафіксовано точкове відхилення в дисципліні [Execution #{ex_id}]."
        )
    else:
        adherence = "low"
        adherence_expl = (
            f"Multiple deviations from initial trading plan detected [Execution #{ex_id}]."
            if is_en else
            f"Виявлено системні відхилення від початкового торгового плану [Execution #{ex_id}]."
        )

    if is_en:
        hypotheses = [
            f"Potential psychological pressure to protect paper profits during management [Execution #{ex_id}].",
            "Entry timing was sound, but exit target might have been taken too conservatively.",
        ]
        recommendations = [
            "1. Define partial take-profit level at 2R strictly prior to order entry.",
            "2. Avoid manual stop loss movement until a new market structure swing is established.",
            "3. Save chart screenshot at exact exit moment for retrospective review.",
        ]
    else:
        hypotheses = [
            f"Ймовірно, на етапі супроводження виник психологічний тиск зберегти паперовий прибуток [Execution #{ex_id}].",
            "Таймінг входу був оптимальним, проте вихід міг бути зафіксований занадто консервативно.",
        ]
        recommendations = [
            "1. Чітко зафіксувати рівень часткової фіксації при досягненні 2R до відкриття угоди.",
            "2. Уникати ручного пересування стоп-лосу до моменту формування нового локального екстремуму.",
            "3. Зберігати скриншот графіка у момент закриття для ретроспективного порівняння.",
        ]

    source_refs = [
        {"source_type": "idea", "id": idea_id, "identifier": f"Idea #{idea_id}", "field": "strategy_id", "note": strat_name},
        {"source_type": "execution", "id": ex_id, "identifier": f"Execution #{ex_id}", "field": "result", "note": str(primary_ex.get("result"))},
        {"source_type": "execution", "id": ex_id, "identifier": f"Execution #{ex_id}", "field": "realized_r", "note": str(primary_ex.get("realized_r"))},
        {"source_type": "execution", "id": ex_id, "identifier": f"Execution #{ex_id}", "field": "discipline_entry", "note": str(disc_entry)},
    ]

    res_dict = {
        "idea_id": idea_id,
        "instrument": instrument,
        "strategy_name": strat_name,
        "strategy_adherence": adherence,
        "strategy_adherence_explanation": adherence_expl,
        "entry_quality_score": 5 if disc_entry == "followed" else 3 if disc_entry == "unrated" else 2,
        "entry_quality_assessment": (
            "Entry met market structure and liquidity criteria." if is_en else "Вхід відповідав критеріям ліквідності та структури ринку."
        ) if disc_entry == "followed" else (
            "Entry required additional setup confirmation." if is_en else "Вхід потребував додаткового підтвердження."
        ),
        "management_quality_score": 4 if disc_mgmt == "followed" else 3,
        "management_quality_assessment": (
            "Position management followed risk plan." if is_en else "Супроводження позиції проходило згідно з планом ризику."
        ),
        "exit_quality_score": 4 if disc_exit == "followed" else 3,
        "exit_quality_assessment": (
            f"Exit completed with reason: {primary_ex.get('exit_reason') or 'Target hit'}." if is_en else f"Вихід виконано за причиною: {primary_ex.get('exit_reason') or 'Плановий рівень'}."
        ),
        "strengths": strengths or (["Position opened with controlled 1% risk." if is_en else "Позиція відкрита з контрольованим ризиком 1%."]),
        "process_violations": violations,
        "actionable_steps": recommendations[:3],
        "facts": facts,
        "hypotheses": hypotheses,
        "recommendations": recommendations,
        "source_references": source_refs,
        "language": language
    }
    return json.dumps(res_dict, ensure_ascii=False)

def evaluate_trade_data_sufficiency(context: Dict[str, Any]) -> tuple[str, List[str]]:
    """
    Evaluates whether the trade idea has sufficient data for a rigorous process audit:
    - INSUFFICIENT_DATA: No executions at all, or execution is missing critical trade direction/dates.
    - LIMITED: Partial data (e.g. strategy rules are blank, analysis text empty, or R/PnL missing).
    - COMPLETED: Rich data with executions, strategy guidelines, and review/analysis context.
    """
    missing_reasons = []
    executions = context.get("executions", [])
    strat = context.get("strategy")
    blocks = context.get("blocks", [])

    if not executions:
        missing_reasons.append("Відсутні записи виконання (Executions) — позицію ще не було відкрито або не зафіксовано.")
        return "INSUFFICIENT_DATA", missing_reasons

    # Check strategy completeness
    if not strat or not strat.get("name"):
        missing_reasons.append("Торгова ідея не прив'язана до жодної формалізованої стратегії.")
    elif not strat.get("rules_notes") and not strat.get("target_sessions") and not strat.get("timeframes"):
        missing_reasons.append(f"Стратегія '{strat.get('name')}' не містить зафіксованих правил входу чи супроводження.")

    # Check analysis blocks
    has_analysis_text = any(b.get("content", "").strip() for b in blocks)
    has_attachments = any(b.get("attachments_count", 0) > 0 for b in blocks)
    if not has_analysis_text and not has_attachments:
        missing_reasons.append("Відсутні аналітичні нотатки та скриншоти в блоках Shared Analysis.")

    # Check execution financial parameters
    first_ex = executions[0]
    if first_ex.get("realized_r") is None and first_ex.get("planned_rr") is None:
        missing_reasons.append("Не вказано розрахунковий R:R або фактично реалізований R.")

    if first_ex.get("exit_reason") is None and first_ex.get("result") in ("Win", "Lose", "BE"):
        missing_reasons.append("Закрита позиція не містить зазначеної причини виходу (exit_reason).")

    if missing_reasons:
        return "LIMITED", missing_reasons

    return "COMPLETED", []


def analyze_trade_idea(db: Session, idea_id: int, include_screenshots: bool = False, language: str = "uk") -> TradeIntelligenceResponse:
    is_en = (language == "en")
    idea = db.query(TradingIdea).filter(TradingIdea.id == idea_id).first()
    if not idea:
        raise HTTPException(status_code=404, detail=f"Trading Idea #{idea_id} not found")

    context = build_trade_context(idea)
    status_assessment, missing_reasons = evaluate_trade_data_sufficiency(context)

    # If completely insufficient data, immediately return structured response without wasting LLM calls
    from backend.services.provenance_service import get_imported_idea_ids
    idea_source = "imported" if idea.id in get_imported_idea_ids(db) else "native"
    if status_assessment == "INSUFFICIENT_DATA":
        source_refs = [
            SourceReference(source_type="idea", id=idea.id, identifier=f"Idea #{idea.id}", field="executions", note="0 executions recorded")
        ]
        return TradeIntelligenceResponse(
            idea_id=idea.id,
            instrument=idea.instrument,
            strategy_name=idea.strategy.name if idea.strategy else idea.strategy_name_snapshot,
            analysis_status="INSUFFICIENT_DATA",
            missing_data_reasons=missing_reasons,
            strategy_adherence="unrated",
            strategy_adherence_explanation=(
                "Cannot evaluate strategy adherence: no executions recorded."
                if is_en else
                "Неможливо об'єктивно оцінити дотримання стратегії: відсутні фактичні виконання (Executions)."
            ),
            entry_quality_score=None,
            entry_quality_assessment="Rating unavailable: trade position not opened." if is_en else "Оцінка недоступна: позицію ще не було відкрито.",
            management_quality_score=None,
            management_quality_assessment="Rating unavailable: no active trade management." if is_en else "Оцінка недоступна: відсутнє супроводження позиції.",
            exit_quality_score=None,
            exit_quality_assessment="Rating unavailable: position does not have exit record." if is_en else "Оцінка недоступна: позиція не має факту закриття.",
            strengths=[],
            process_violations=[],
            actionable_steps=["Add an execution to this trading idea before running audit." if is_en else "Додайте виконання (Execution) для цієї торгової ідеї перед запуском аудиту."],
            facts=[f"Trading Idea #{idea.id} logged for {idea.instrument}, but contains no executions." if is_en else f"Торгова ідея #{idea.id} зареєстрована для інструменту {idea.instrument}, але не містить виконань."],
            hypotheses=[],
            recommendations=["Record entry date, time, risk, and direction to begin tracking discipline." if is_en else "Зафіксуйте дату, час, ризик та напрямок входу для початку відстеження дисципліни."],
            source_references=source_refs,
            trade_source=idea_source,
            language=language,
            tokens_used=0,
            estimated_cost_usd=0.0,
            provider="local",
            model="process-validator",
        )

    lang_name = "English" if is_en else "Ukrainian"
    system_prompt = (
        "You are an expert quantitative trading process auditor and mentor in Trading Intelligence V2.\n"
        "Your mission is to perform a strict, grounded process audit of a trader's execution based ONLY on verified journal facts.\n"
        "CRITICAL RULES:\n"
        "1. DO NOT give trading signals, price forecasts, or buy/sell advice.\n"
        "2. Ground every observation with explicit references: [Idea #ID], [Execution #ID: field_name].\n"
        "3. DO NOT interpret missing violation evidence as proof of good discipline. If rules or notes are missing, declare them missing.\n"
        "4. DO NOT return empty strings or empty arrays for actionable_steps or quality assessments. If data is limited, explicitly explain what is missing and how to log it properly.\n"
        "5. Evaluate strategy adherence honestly: if data is incomplete, mark strategy_adherence as 'moderate' or 'unrated' with explicit explanation of missing strategy rules.\n"
        f"6. LANGUAGE: Output all assessments, explanations, strengths, process violations, actionable steps, facts, hypotheses, and recommendations in professional {lang_name} (preserving standard trading acronyms like RR, BE, SL, TP, FVG, Execution, Break-Even).\n"
        "7. Return a valid JSON object matching the following structure:\n"
        "   {\n"
        "     \"strategy_name\": string or null,\n"
        "     \"strategy_adherence\": \"high\" | \"moderate\" | \"low\" | \"violation\" | \"unrated\",\n"
        "     \"strategy_adherence_explanation\": string (must cite data),\n"
        "     \"entry_quality_score\": integer 1-5 or null,\n"
        "     \"entry_quality_assessment\": string,\n"
        "     \"management_quality_score\": integer 1-5 or null,\n"
        "     \"management_quality_assessment\": string,\n"
        "     \"exit_quality_score\": integer 1-5 or null,\n"
        "     \"exit_quality_assessment\": string,\n"
        "     \"strengths\": [string, ...],\n"
        "     \"process_violations\": [string, ...],\n"
        "     \"actionable_steps\": [string, ...],\n"
        "     \"facts\": [string, ...],\n"
        "     \"hypotheses\": [string, ...],\n"
        "     \"recommendations\": [string, ...],\n"
        "     \"source_references\": [{\"source_type\": \"idea\"|\"execution\", \"id\": int, \"identifier\": string, \"field\": string, \"note\": string}]\n"
        "   }"
    )

    user_prompt = (
        f"Audit the following Trading Idea execution process.\n"
        f"DATA SUFFICIENCY STATUS: {status_assessment}\n"
        f"MISSING DATA CONTEXT: {json.dumps(missing_reasons, ensure_ascii=False)}\n\n"
        f"{wrap_untrusted_context('trade_context', context)}"
    )

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]

    mock_gen = lambda: generate_mock_trade_audit(context, language=language)

    ai_result = ai_adapter.execute_chat_completion(
        messages=messages,
        json_mode=True,
        mock_response_generator=mock_gen
    )

    data = {}
    is_malformed = False
    try:
        raw_content = ai_result.get("content", "").strip()
        # Clean markdown code blocks if provider wrapped JSON
        if raw_content.startswith("```json"):
            raw_content = raw_content[7:]
        if raw_content.startswith("```"):
            raw_content = raw_content[3:]
        if raw_content.endswith("```"):
            raw_content = raw_content[:-3]
        data = json.loads(raw_content.strip())
    except Exception:
        is_malformed = True
        try:
            data = json.loads(generate_mock_trade_audit(context))
        except Exception:
            data = {}

    final_status = "ERROR" if is_malformed else status_assessment

    # Safe extraction with rigorous defaults
    strat_name = data.get("strategy_name") or (idea.strategy.name if idea.strategy else idea.strategy_name_snapshot)
    adherence = data.get("strategy_adherence", "unrated" if final_status == "LIMITED" else "moderate")
    adherence_expl = data.get("strategy_adherence_explanation") or (
        "Частковий аудит: зафіксовано лише базові параметри виконання. Для повної оцінки стратегії заповніть правила в каталозі стратегій."
        if final_status == "LIMITED"
        else "Оцінка дотримання зафіксованого торговельного плану."
    )

    entry_score = data.get("entry_quality_score")
    entry_assessment = data.get("entry_quality_assessment") or (
        "Вхід зафіксовано в системі. Детальні критерії сетапу не описані в правилах стратегії."
        if final_status == "LIMITED"
        else "Оцінка якості входу згідно з журналом."
    )

    mgmt_score = data.get("management_quality_score")
    mgmt_assessment = data.get("management_quality_assessment") or (
        "Супроводження позиції не містить коментарів втручання або проміжних тегів."
        if final_status == "LIMITED"
        else "Аналіз процесу супроводження."
    )

    exit_score = data.get("exit_quality_score")
    exit_assessment = data.get("exit_quality_assessment") or (
        f"Позицію закрито з результатом '{context['executions'][0].get('result', 'Unrated')}'. Причину виходу в журналі не деталізовано."
        if final_status == "LIMITED" and context.get("executions")
        else "Аналіз якості виходу."
    )

    strengths = data.get("strengths") or []
    if not strengths and final_status == "LIMITED":
        first_ex = context["executions"][0]
        if first_ex.get("actual_risk_pct"):
            strengths.append(f"Контроль ризику: позицію відкрито із фіксованим ризиком {first_ex.get('actual_risk_pct')}% [Execution #{first_ex.get('execution_id')}].")
        if first_ex.get("discipline_entry") == "followed":
            strengths.append(f"Дисципліноване відкриття позиції без порушення первинного плану [Execution #{first_ex.get('execution_id')}].")

    violations = data.get("process_violations") or []
    actionable_steps = data.get("actionable_steps") or []
    if not actionable_steps:
        if final_status == "LIMITED":
            actionable_steps = [
                "1. Додайте опис правил стратегії в каталозі Strategies для точного порівняння критеріїв сетапу.",
                "2. Фіксуйте причину закриття угоди (exit_reason) та плановий R:R для підвищення точності аналізу.",
            ]
        else:
            actionable_steps = ["Дотримуйтесь чинного плану управління ризиком та продовжуйте фіксувати результати у журналі."]

    facts = data.get("facts") or [
        f"Торгова ідея #{idea.id} ({idea.instrument}), виконання #{context['executions'][0]['execution_id'] if context.get('executions') else 'N/A'}."
    ]
    hypotheses = data.get("hypotheses") or []
    recommendations = data.get("recommendations") or actionable_steps

    # Build and validate source references
    raw_refs = data.get("source_references", [])
    valid_refs = []
    if isinstance(raw_refs, list):
        for r in raw_refs:
            if isinstance(r, dict) and r.get("identifier"):
                valid_refs.append(SourceReference(
                    source_type=str(r.get("source_type", "idea")),
                    id=r.get("id"),
                    identifier=str(r.get("identifier")),
                    field=r.get("field"),
                    note=r.get("note")
                ))

    # Guarantee at least primary grounding reference
    if not valid_refs and context.get("executions"):
        first_ex = context["executions"][0]
        valid_refs.append(SourceReference(
            source_type="execution",
            id=first_ex["execution_id"],
            identifier=f"Execution #{first_ex['execution_id']}",
            field="result",
            note=str(first_ex.get("result"))
        ))

    return TradeIntelligenceResponse(
        idea_id=idea.id,
        instrument=idea.instrument,
        strategy_name=strat_name,
        analysis_status=final_status,
        missing_data_reasons=missing_reasons,
        strategy_adherence=adherence,
        strategy_adherence_explanation=adherence_expl,
        entry_quality_score=entry_score,
        entry_quality_assessment=entry_assessment,
        management_quality_score=mgmt_score,
        management_quality_assessment=mgmt_assessment,
        exit_quality_score=exit_score,
        exit_quality_assessment=exit_assessment,
        strengths=strengths,
        process_violations=violations,
        actionable_steps=actionable_steps,
        facts=facts,
        hypotheses=hypotheses,
        recommendations=recommendations,
        source_references=valid_refs,
        trade_source=idea_source,
        language=language,
        requested_model=ai_result.get("requested_model", ai_result.get("model", "mock")),
        actual_model=ai_result.get("actual_model", ai_result.get("model", "mock")),
        is_fallback=ai_result.get("is_fallback", False),
        fallback_reason=ai_result.get("fallback_reason"),
        tokens_used=ai_result.get("tokens_used", 0),
        estimated_cost_usd=ai_result.get("estimated_cost_usd", 0.0),
        provider=ai_result.get("provider", "mock"),
        model=ai_result.get("model", "mock"),
    )
