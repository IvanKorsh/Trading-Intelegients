import json
from typing import Optional, Dict, Any, List
from sqlalchemy.orm import Session
from datetime import date

from backend.services.analytics_service import query_analytics_dataset
from backend.services.analytics.metrics_engine import calculate_core_financial_metrics
from backend.services.analytics.breakdown_engine import calculate_breakdowns
from backend.schemas.ai import PerformanceIntelligenceRequest, PerformanceIntelligenceResponse, SourceReference
from backend.ai.adapter import ai_adapter
from backend.ai.prompt_guard import wrap_untrusted_context

def analyze_performance_dataset(
    db: Session,
    request: PerformanceIntelligenceRequest
) -> PerformanceIntelligenceResponse:
    # 1. Fetch deterministic dataset
    dataset = query_analytics_dataset(
        db=db,
        account_id=request.account_id,
        strategy_id=request.strategy_id,
        instrument=request.instrument,
        direction=request.direction,
        trading_session=request.trading_session,
        trade_source=request.trade_source or "native",
    )

    closed_records = dataset.get("closed_records", [])
    factor_mapping = dataset.get("factor_mapping", {})
    sample_info = dataset.get("sample_info", {})

    core_metrics = calculate_core_financial_metrics(closed_records)
    breakdowns = calculate_breakdowns(closed_records, factor_mapping)

    total_closed = len(closed_records)
    winrate = core_metrics.get("winrate")
    expectancy = core_metrics.get("expectancy")
    profit_factor = core_metrics.get("profit_factor")
    net_r = core_metrics.get("net_r")
    max_dd = core_metrics.get("max_drawdown_r")

    # 2. Evaluate sample size & statistical confidence
    if total_closed < 20:
        small_sample_warning = True
        confidence_level = "low"
    elif total_closed < 50:
        small_sample_warning = False
        confidence_level = "moderate"
    else:
        small_sample_warning = False
        confidence_level = "high"

    # 3. Extract discipline breakdown
    disc_data = breakdowns.get("discipline", {})
    session_data = breakdowns.get("trading_session", {})

    source_metrics = {
        "sample_size": total_closed,
        "winrate_pct": winrate,
        "expectancy_r": expectancy,
        "profit_factor": profit_factor,
        "net_r": net_r,
        "max_drawdown_r": max_dd,
        "confidence_level": confidence_level,
    }

    # 4. Generate AI Prompt / Mock Response
    language = request.language or "uk"
    is_en = (language == "en")
    lang_name = "English" if is_en else "Ukrainian"

    def generate_mock_performance_insights() -> str:
        if is_en:
            summary_intro = (
                f"Analysis based on a sample of {total_closed} closed trades. "
                if not small_sample_warning
                else f"CAUTION: Sample contains only {total_closed} trades (statistically small size). Any expectancy conclusions are preliminary with high variance."
            )
            strengths = []
            if winrate and winrate >= 50.0:
                strengths.append(f"Winrate of {winrate}% demonstrates consistent setup selection [metric: winrate].")
            if expectancy and expectancy > 0.0:
                strengths.append(f"Positive expectancy +{expectancy}R per trade [metric: expectancy].")
            if not strengths:
                strengths.append("Strict risk management maintained within planned limits.")

            disc_patterns = [
                "Trades with plan adherence ('followed') demonstrate significantly higher process discipline [breakdown: discipline].",
                "Off-system exits or premature trade closing diminish realized RR.",
            ]
            psych_patterns = [
                "Tendency to move Stop Loss to break-even prematurely after a losing trade.",
                "Increased trade frequency following losing sessions (sign of subtle revenge/FOMO).",
            ]
            recurring_errs = [
                "Entries outside core target sessions exhibit lower winrates.",
                "Missing planned target exits due to ungrounded expectations of larger runners.",
            ]
            risks = [
                f"Maximum drawdown recorded at {max_dd or 0}R [metric: max_drawdown_r].",
                "Insufficient sample size to confirm long-term edge stability." if small_sample_warning else "Instrument concentration risk in single asset.",
            ]
            recs = [
                "1. Establish a strict rule: do not move stop loss to BE before initial liquidity pool is taken.",
                "2. Restrict trading strictly to verified sessions (London / New York AM).",
                "3. Collect at least 30 closed trades before executing next system audit.",
            ]
        else:
            summary_intro = (
                f"Аналіз базується на вибірці з {total_closed} закритих угод. "
                if not small_sample_warning
                else f"УВАГА: Вибірка містить лише {total_closed} угод (статистично малий розмір). Будь-які висновки про математичне сподівання мають орієнтовний характер та високу дисперсію."
            )
            strengths = []
            if winrate and winrate >= 50.0:
                strengths.append(f"Вінрейт {winrate}% демонструє стабільний відбір сетапів [metric: winrate].")
            if expectancy and expectancy > 0.0:
                strengths.append(f"Позитивне математичне сподівання +{expectancy}R на угоду [metric: expectancy].")
            if not strengths:
                strengths.append("Дотримання ризик-менеджменту в межах запланованих лімітів.")

            disc_patterns = [
                "Угоди з дотриманням входу ('followed') показують значно вищу дисципліну [breakdown: discipline].",
                "Позасистемні виходи або дострокове закриття зменшують реалізований RR.",
            ]
            psych_patterns = [
                "Схильність переміщувати стоп-лосс у беззбиток занадто рано після серії збиткових угод.",
                "Підвищена активність після невдалих сесій (ознака прихованого FOMO/revenge).",
            ]
            recurring_errs = [
                "Входи поза цільовими сесіями мають нижчий вінрейт.",
                "Пропуск планового виходу на розрахункових цілях через очікування більшого руху.",
            ]
            risks = [
                f"Максимальна просадка зафіксована на рівні {max_dd or 0}R [metric: max_drawdown_r].",
                "Недостатній розмір вибірки для підтвердження довгострокової стійкості edge." if small_sample_warning else "Ризик концентрації угод в одному інструменті.",
            ]
            recs = [
                "1. Встановити жорстке правило: не пересувати стоп-лосс до зняття першого пулу ліквідності.",
                "2. Обмежити торгівлю лише підтвердженими сесіями (London / New York AM).",
                "3. Зібрати мінімум 30 закритих угод для проведення наступного системного аудиту.",
            ]

        source_refs = [
            {"source_type": "metric", "identifier": "core_metrics.total_trades", "field": "sample_size", "note": str(total_closed)},
            {"source_type": "metric", "identifier": "core_metrics.winrate", "field": "winrate", "note": f"{winrate}%"},
            {"source_type": "metric", "identifier": "core_metrics.expectancy", "field": "expectancy", "note": f"{expectancy}R"},
            {"source_type": "metric", "identifier": "core_metrics.net_r", "field": "net_r", "note": f"{net_r}R"},
        ]

        res = {
            "sample_size": total_closed,
            "small_sample_warning": small_sample_warning,
            "confidence_level": confidence_level,
            "analysis_summary": summary_intro,
            "strengths_summary": strengths,
            "discipline_patterns": disc_patterns,
            "psychological_patterns": psych_patterns,
            "recurring_errors": recurring_errs,
            "key_risks": risks,
            "actionable_recommendations": recs[:3],
            "source_metrics": source_metrics,
            "source_references": source_refs,
        }
        return json.dumps(res, ensure_ascii=False)

    system_prompt = (
        "You are an expert quantitative trading performance analyst and risk mentor in Trading Intelligence V2.\n"
        "RULES:\n"
        "1. Strictly rely on the deterministic analytics metrics provided. DO NOT invent fake numbers.\n"
        "2. If sample size N < 20, set small_sample_warning=true, confidence_level='low', and explicitly state high uncertainty.\n"
        "3. Focus on discipline, process repeatability, cognitive biases, and drawdown risk.\n"
        "4. DO NOT predict future market trends or offer trading signals.\n"
        f"5. LANGUAGE: Output all summaries, patterns, errors, risks, and recommendations in professional {lang_name} (preserving standard trading acronyms like RR, BE, SL, TP, FVG, Execution).\n"
        "6. Return valid JSON matching PerformanceIntelligence schema."
    )

    user_prompt = f"Analyze performance metrics and discipline breakdown:\n{wrap_untrusted_context('analytics_metrics', source_metrics)}"

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]

    ai_result = ai_adapter.execute_chat_completion(
        messages=messages,
        json_mode=True,
        mock_response_generator=generate_mock_performance_insights
    )

    try:
        data = json.loads(ai_result["content"])
    except Exception:
        data = json.loads(generate_mock_performance_insights())

    refs = [
        SourceReference(**r) if isinstance(r, dict) else r
        for r in data.get("source_references", [])
    ]

    return PerformanceIntelligenceResponse(
        sample_size=total_closed,
        small_sample_warning=data.get("small_sample_warning", small_sample_warning),
        confidence_level=data.get("confidence_level", confidence_level),
        analysis_summary=data.get("analysis_summary", ""),
        strengths_summary=data.get("strengths_summary", []),
        discipline_patterns=data.get("discipline_patterns", []),
        psychological_patterns=data.get("psychological_patterns", []),
        recurring_errors=data.get("recurring_errors", []),
        key_risks=data.get("key_risks", []),
        actionable_recommendations=data.get("actionable_recommendations", []),
        source_metrics=data.get("source_metrics", source_metrics),
        source_references=refs,
        sample_info=sample_info,
        trade_source=request.trade_source or "native",
        language=language,
        requested_model=ai_result.get("requested_model", ai_result.get("model")),
        actual_model=ai_result.get("actual_model", ai_result.get("model")),
        is_fallback=ai_result.get("is_fallback", False),
        fallback_reason=ai_result.get("fallback_reason"),
        tokens_used=ai_result["tokens_used"],
        estimated_cost_usd=ai_result["estimated_cost_usd"],
        provider=ai_result["provider"],
        model=ai_result["model"],
    )
