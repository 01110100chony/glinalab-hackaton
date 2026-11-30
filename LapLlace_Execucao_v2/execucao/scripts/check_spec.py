#!/usr/bin/env python3
"""Check planning fixtures with the Python standard library only.

This is not a product simulator, smart-contract test, API test or deployment
test. Production policy and settlement authority belong to Solidity. This
script checks the arithmetic, units and boundaries of the supplied examples.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
UINT64_MAX = (1 << 64) - 1
UINT256_MAX = (1 << 256) - 1
BPS = 10_000
SCALE = 1_000_000


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def read_json(relative: str):
    def reject_duplicate_keys(pairs):
        result = {}
        for key, value in pairs:
            require(key not in result, f"Duplicate JSON key: {key}")
            result[key] = value
        return result
    return json.loads(
        (ROOT / relative).read_text(encoding="utf-8"),
        object_pairs_hook=reject_duplicate_keys,
    )


def uint(value, field: str, maximum: int = UINT256_MAX) -> int:
    require(isinstance(value, str), f"{field}: integer must be a decimal string")
    require(re.fullmatch(r"0|[1-9][0-9]*", value) is not None,
            f"{field}: canonical unsigned decimal required")
    number = int(value)
    require(number <= maximum, f"{field}: integer exceeds permitted range")
    return number


def sint(value, field: str) -> int:
    require(isinstance(value, str), f"{field}: signed integer must be a string")
    require(re.fullmatch(r"0|-?[1-9][0-9]*", value) is not None,
            f"{field}: canonical signed decimal required")
    return int(value)


def schema_subset(value, node: dict, schema: dict, path: str) -> None:
    """Validate exactly the object/string/$ref subset used by policy.schema.

    This intentionally is not a general-purpose JSON Schema implementation.
    Unknown validation keywords cause failure instead of being ignored.
    """
    supported = {
        "$schema", "$id", "$defs", "$ref", "title", "description",
        "type", "required", "properties", "additionalProperties",
        "pattern", "const",
    }
    require(set(node) <= supported, f"{path}: unsupported schema keyword")
    if "$ref" in node:
        ref = node["$ref"]
        require(ref.startswith("#/$defs/"), f"{path}: only local $defs supported")
        schema_subset(value, schema["$defs"][ref.split("/")[-1]], schema, path)
        return
    if node.get("type") == "object":
        require(isinstance(value, dict), f"{path}: object required")
        require(set(node.get("required", [])) <= set(value),
                f"{path}: required field missing")
        if node.get("additionalProperties") is False:
            require(set(value) <= set(node.get("properties", {})),
                    f"{path}: unexpected field")
        for key, child in node.get("properties", {}).items():
            if key in value:
                schema_subset(value[key], child, schema, f"{path}.{key}")
    elif node.get("type") == "string":
        require(isinstance(value, str), f"{path}: string required")
    if "const" in node:
        require(value == node["const"], f"{path}: invalid constant")
    if "pattern" in node:
        require(re.fullmatch(node["pattern"], value) is not None,
                f"{path}: invalid string format")


def validate_policy(value: dict, schema: dict, name: str) -> None:
    schema_subset(value, schema, schema, name)
    uint(value["formatVersion"], "formatVersion", 65535)
    for asset in ("eur", "usd"):
        cap = uint(value[asset]["capBps"], f"{asset}.capBps", BPS)
        require(cap > 0, "capBps must be positive")
        uint(value[asset]["lockDurationSeconds"],
             f"{asset}.lockDurationSeconds", UINT64_MAX)
    mask = uint(value["pairsMask"], "pairsMask", 65535)
    for origin in range(4):
        for destination in range(4):
            if origin == 0 or destination == 0:
                require(mask & (1 << (origin * 4 + destination)) == 0,
                        "Unknown jurisdiction cannot be enabled")


def phase_expiry(created: int, maturity: int, requested: int, offer: int) -> int:
    # This arithmetic rule checks fixtures, not a live contract.
    candidates = (requested, offer, maturity) if created < maturity else (requested, offer)
    return min(candidates)


def money(atoms: int) -> str:
    sign = "-" if atoms < 0 else ""
    whole, fraction = divmod(abs(atoms), SCALE)
    return f"{sign}{whole}.{fraction:06d}"


def economic_expected(scenario: dict) -> dict[str, int]:
    inp = scenario["inputs"]
    require(inp["baseSymbol"] == "EURf" and inp["quoteSymbol"] == "USDf",
            "Canonical pair must be EURf/USDf")
    require(inp["baseDecimals"] == "6" and inp["quoteDecimals"] == "6",
            "This fixture formula requires six decimals on both tokens")
    n = {k: uint(v, k) for k, v in inp.items()
         if k not in {"baseSymbol", "quoteSymbol"}}
    for key in ("spreadBps", "earlyPenaltyBps", "primarySpreadBps",
                "redemptionSpreadBps", "redemptionEarlyPenaltyBps", "discountBps"):
        require(n[key] <= BPS, f"{key}: exceeds 10000 bps")
    require(n["spreadBps"] + n["earlyPenaltyBps"] < BPS,
            "Service retention must be below gross")
    require(n["redemptionSpreadBps"] + n["redemptionEarlyPenaltyBps"] < BPS,
            "Redemption retention must be below reference")
    for key in ("cycleStartsAt", "cycleDurationSeconds", "proposalCreatedAt",
                "requestedExpiresAt", "offerExpiresAt"):
        require(n[key] <= UINT64_MAX, f"{key}: exceeds uint64")
    maturity = n["cycleStartsAt"] + n["cycleDurationSeconds"]
    require(maturity <= UINT64_MAX, "Economic maturity overflows uint64")
    early = n["proposalCreatedAt"] < maturity
    expected_rate = n["referenceRateMicros"] * (BPS - n["discountBps"]) // BPS
    require(n["bidRateMicros"] == expected_rate, "Discount counted incorrectly")
    require(n["baseAmountAtoms"] > 0 and n["bidRateMicros"] > 0, "Positive amount/rate required")
    reference = n["baseAmountAtoms"] * n["referenceRateMicros"] // SCALE
    gross = n["baseAmountAtoms"] * n["bidRateMicros"] // SCALE
    penalty_bps = n["earlyPenaltyBps"] if early else 0
    spread = gross * n["spreadBps"] // BPS
    penalty = gross * penalty_bps // BPS
    seller_net = gross - spread - penalty
    treasury = spread + penalty
    primary = reference + reference * n["primarySpreadBps"] // BPS
    redemption = (reference - reference * n["redemptionSpreadBps"] // BPS
                  - reference * (n["redemptionEarlyPenaltyBps"] if early else 0) // BPS)
    expiry = phase_expiry(n["proposalCreatedAt"], maturity,
                         n["requestedExpiresAt"], n["offerExpiresAt"])
    require(expiry > n["proposalCreatedAt"], "Proposal must not be born expired")
    require(seller_net > 0 and gross == seller_net + treasury,
            "Quote conservation failed")
    return {
        "economicWindowEnd": maturity,
        "effectiveExpiresAt": expiry,
        "appliedPenaltyBps": penalty_bps,
        "referenceQuoteAtoms": reference,
        "grossQuoteAtoms": gross,
        "spreadAtoms": spread,
        "penaltyAtoms": penalty,
        "sellerNetAtoms": seller_net,
        "treasuryAtoms": treasury,
        "buyerTotalAtoms": gross,
        "primaryQuoteAtoms": primary,
        "redemptionQuoteAtoms": redemption,
        "buyerSavingsAgainstPrimaryAtoms": primary - gross,
        "sellerGainAgainstRedemptionAtoms": seller_net - redemption,
    }


def main() -> None:
    print("ESCOPO: verificação de especificação e fixtures; NÃO são testes do produto.")
    schema = read_json("schemas/policy.schema.json")
    policies = [read_json(f"fixtures/policy-v{i}.json") for i in (1, 2)]
    for i, policy in enumerate(policies, 1):
        validate_policy(policy, schema, f"policy-v{i}")
        require(policy["pairsMask"] == "1632", "Canonical mask changed")
        require(policy["usd"]["capBps"] == "2500", "USD cap must remain 2500")
        require(all(policy[asset]["lockDurationSeconds"] == "604800"
                    for asset in ("eur", "usd")), "Canonical lockup must be seven days")
    require([p["eur"]["capBps"] for p in policies] == ["2500", "1500"],
            "Canonical EUR caps changed")
    print("OK políticas: 2 fixtures; EUR 2500→1500 bps; USD 2500; carência 604800 s; máscara 1632.")

    economics = read_json("fixtures/economic_scenarios.json")
    require(economics["artifactStatus"] == "planning-fixtures-only", "Fixture status must be explicit")
    require(len(economics["scenarios"]) >= 3, "At least three economic scenarios required")
    identifiers = set()
    for scenario in economics["scenarios"]:
        require(scenario["id"] not in identifiers, "Duplicate scenario id")
        identifiers.add(scenario["id"])
        expected = economic_expected(scenario)
        require(set(expected) == set(scenario["expected"]), "Expected fields differ")
        for key, value in expected.items():
            require(sint(scenario["expected"][key], key) == value,
                    f"{scenario['id']}.{key}: arithmetic mismatch")
        print(f"OK economia [{scenario['id']}]: comprador {money(expected['buyerTotalAtoms'])}; "
              f"vendedor {money(expected['sellerNetAtoms'])}; estrutura {money(expected['treasuryAtoms'])} USDf.")

    boundary = economics["maturityBoundary"]
    maturity = uint(boundary["economicWindowEnd"], "economicWindowEnd", UINT64_MAX)
    created = uint(boundary["oldProposalCreatedAt"], "oldProposalCreatedAt", UINT64_MAX)
    requested = uint(boundary["requestedExpiresAt"], "requestedExpiresAt", UINT64_MAX)
    offer = uint(boundary["offerExpiresAt"], "offerExpiresAt", UINT64_MAX)
    old_expiry = phase_expiry(created, maturity, requested, offer)
    require(old_expiry == maturity == uint(boundary["expectedOldExpiresAt"], "expectedOldExpiresAt"),
            "Pre-maturity proposal must expire at maturity")
    for key in ("beforeBoundary", "atBoundary"):
        point = boundary[key]
        require((uint(point["at"], key) < old_expiry) is point["timeValidOnly"],
                "Exclusive expiry boundary failed")
    new = boundary["newProposalAtBoundary"]
    new_created = uint(new["createdAt"], "new.createdAt")
    new_expiry = phase_expiry(new_created, maturity, requested, offer)
    require(new_created == maturity and new["appliedPenaltyBps"] == "0", "Penalty must cease at maturity")
    require(new_expiry == uint(new["expectedExpiresAt"], "new.expectedExpiresAt") and new_expiry > maturity,
            "A post-maturity proposal must use normal future expiry")
    print("OK maturidade: proposta antiga expira em T; nova em T cobra 0 bps e tem expiração normal após T.")

    cases = read_json("fixtures/policy_comparison_cases.json")["cases"]
    for case in cases:
        supply = uint(case["supplyAtoms"], "supplyAtoms")
        require(supply > 0, "Supply must be positive")
        balance = sum(uint(v, "walletBalance") for v in case["buyerWalletBalancesAtoms"])
        after = balance + uint(case["transferAtoms"], "transferAtoms")
        require(after == uint(case["expectedAfterAtoms"], "expectedAfterAtoms"), "Group sum mismatch")
        require(after * BPS // supply == uint(case["expectedConcentrationBps"], "expectedConcentrationBps"),
                "Concentration display mismatch")
        for i, policy in enumerate(policies, 1):
            cap = supply * int(policy["eur"]["capBps"]) // BPS
            require((after <= cap) is case[f"expectedWithinV{i}Cap"], "Cap arithmetic mismatch")
    print("OK concentração: 150 + 30 = 180/1000 = 18%; passa 25% e falha 15%; igualdade de 15% permite.")
    print("CONCLUÍDO: somente consistência dos artefatos de planejamento. Contratos/APIs/deploy não foram testados.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError) as exc:
        print(f"FALHA DE ESPECIFICAÇÃO: {exc}", file=sys.stderr)
        sys.exit(1)
