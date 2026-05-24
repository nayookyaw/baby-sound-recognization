"""Metrics for eval reports: macro-F1, per-class P/R/F1, confusion matrix, calibration."""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)


@dataclass
class ClassificationMetrics:
    macro_f1: float
    per_class: dict[str, dict[str, float]]
    confusion: np.ndarray
    confusion_labels: list[str]
    accuracy: float


def compute(y_true: np.ndarray, y_pred: np.ndarray, classes: list[str]) -> ClassificationMetrics:
    macro_f1 = float(f1_score(y_true, y_pred, average="macro", zero_division=0))
    p = precision_score(y_true, y_pred, average=None, zero_division=0, labels=range(len(classes)))
    r = recall_score(y_true, y_pred, average=None, zero_division=0, labels=range(len(classes)))
    f1 = f1_score(y_true, y_pred, average=None, zero_division=0, labels=range(len(classes)))
    per_class = {
        classes[i]: {"precision": float(p[i]), "recall": float(r[i]), "f1": float(f1[i])}
        for i in range(len(classes))
    }
    cm = confusion_matrix(y_true, y_pred, labels=range(len(classes)))
    acc = float((y_true == y_pred).mean()) if len(y_true) else 0.0
    return ClassificationMetrics(macro_f1, per_class, cm, classes, acc)


def reliability_bins(probs_top: np.ndarray, correct: np.ndarray, n_bins: int = 10) -> list[dict]:
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    out = []
    for i in range(n_bins):
        lo, hi = edges[i], edges[i + 1]
        mask = (probs_top > lo) & (probs_top <= hi)
        if not mask.any():
            out.append({"lo": float(lo), "hi": float(hi), "count": 0,
                       "avg_conf": 0.0, "accuracy": 0.0})
            continue
        out.append({
            "lo": float(lo), "hi": float(hi), "count": int(mask.sum()),
            "avg_conf": float(probs_top[mask].mean()),
            "accuracy": float(correct[mask].mean()),
        })
    return out


def expected_calibration_error(probs_top: np.ndarray, correct: np.ndarray, n_bins: int = 10) -> float:
    bins = reliability_bins(probs_top, correct, n_bins=n_bins)
    n = sum(b["count"] for b in bins)
    if n == 0:
        return 0.0
    return sum(b["count"] / n * abs(b["accuracy"] - b["avg_conf"]) for b in bins)
