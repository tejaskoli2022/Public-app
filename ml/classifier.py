"""Inference service wrapper with confidence routing, keyword attribution, and outage simulation."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib
import numpy as np

from ml.preprocess import preprocess_text


class ModelUnavailableError(RuntimeError):
    """Raised when classifier model is unavailable or simulated offline."""


@dataclass
class PredictionResult:
    model_version: str
    model_name: str
    predicted_department: str
    confidence_score: float
    threshold_used: float
    route_decision: str  # "AUTO_ROUTED" or "MANUAL_REVIEW"
    class_scores: dict[str, float]
    top_terms: list[dict[str, Any]]


class GrievanceClassifierService:
    """Loads the frozen scikit-learn pipeline and executes reproducible routing inference."""

    def __init__(self, artifact_path: Path) -> None:
        self.artifact_path = artifact_path
        self.simulated_unavailable = False
        self._bundle: dict[str, Any] | None = None
        if artifact_path.exists():
            self.load()

    def load(self) -> None:
        if not self.artifact_path.exists():
            raise ModelUnavailableError(f"Model artifact not found at {self.artifact_path}")
        self._bundle = joblib.load(self.artifact_path)

    @property
    def is_loaded(self) -> bool:
        return self._bundle is not None

    @property
    def default_threshold(self) -> float:
        if not self._bundle:
            return 0.65
        return float(self._bundle["selected_threshold"])

    @property
    def model_version(self) -> str:
        if not self._bundle:
            return "unavailable"
        return str(self._bundle["model_version"])

    @property
    def model_name(self) -> str:
        if not self._bundle:
            return "unavailable"
        return str(self._bundle["model_name"])

    def _extract_top_terms(self, clean_text: str, predicted_dept: str, top_k: int = 5) -> list[dict[str, Any]]:
        """Extract top TF-IDF terms contributing to the prediction for operator transparency."""
        if not self._bundle:
            return []
        pipeline = self._bundle["pipeline"]
        tfidf = pipeline.named_steps.get("tfidf")
        clf = pipeline.named_steps.get("clf")
        if tfidf is None or clf is None:
            return []

        vec = tfidf.transform([clean_text])
        feature_names = tfidf.get_feature_names_out()
        nonzero_indices = vec.nonzero()[1]
        if len(nonzero_indices) == 0:
            return []

        classes = list(pipeline.classes_)
        dept_idx = classes.index(predicted_dept) if predicted_dept in classes else 0

        # Use model coefficients if available (LogisticRegression or Calibrated LinearSVC)
        weights: np.ndarray | None = None
        if hasattr(clf, "coef_"):
            weights = clf.coef_[dept_idx]
        elif hasattr(clf, "calibrated_classifiers_") and clf.calibrated_classifiers_:
            base_estimators = [cc.estimator for cc in clf.calibrated_classifiers_ if hasattr(cc.estimator, "coef_")]
            if base_estimators:
                weights = np.mean([est.coef_[dept_idx] for est in base_estimators], axis=0)

        scored_terms: list[dict[str, Any]] = []
        for idx in nonzero_indices:
            tfidf_val = float(vec[0, idx])
            weight_val = float(weights[idx]) if weights is not None else 1.0
            contribution = tfidf_val * weight_val
            scored_terms.append(
                {
                    "term": str(feature_names[idx]),
                    "tfidf": round(tfidf_val, 4),
                    "impact": round(contribution, 4),
                }
            )

        scored_terms.sort(key=lambda item: item["impact"], reverse=True)
        return scored_terms[:top_k]

    def predict(self, raw_text: str, threshold_override: float | None = None) -> PredictionResult:
        if self.simulated_unavailable:
            raise ModelUnavailableError("Classifier service is currently simulated offline.")
        if not self._bundle:
            raise ModelUnavailableError("Classifier model artifact is not loaded.")

        clean = preprocess_text(raw_text)
        if not clean:
            raise ModelUnavailableError("Preprocessed complaint text is empty.")

        pipeline = self._bundle["pipeline"]
        probs = pipeline.predict_proba([clean])[0]
        classes = list(pipeline.classes_)

        class_scores = {
            str(dept): round(float(prob), 4)
            for dept, prob in sorted(zip(classes, probs), key=lambda pair: pair[1], reverse=True)
        }
        best_idx = int(np.argmax(probs))
        predicted_dept = str(classes[best_idx])
        confidence = round(float(probs[best_idx]), 4)

        threshold = float(threshold_override if threshold_override is not None else self.default_threshold)
        route_decision = "AUTO_ROUTED" if confidence >= threshold else "MANUAL_REVIEW"
        top_terms = self._extract_top_terms(clean, predicted_dept)

        return PredictionResult(
            model_version=self.model_version,
            model_name=self.model_name,
            predicted_department=predicted_dept,
            confidence_score=confidence,
            threshold_used=round(threshold, 4),
            route_decision=route_decision,
            class_scores=class_scores,
            top_terms=top_terms,
        )
