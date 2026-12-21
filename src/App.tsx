import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  CandidateOption,
  CaseFile,
  CategoryOption,
  DataMode,
  ServiceStatus,
} from "../shared/casefile.ts";
import {
  ApiClientError,
  fetchCandidates,
  fetchCaseFile,
  fetchCategories,
  fetchStatus,
} from "./api-client.ts";
import { CaseHeader } from "./components/CaseHeader.tsx";
import { DocketPicker } from "./components/DocketPicker.tsx";
import { ExhibitsSection } from "./components/ExhibitsSection.tsx";
import { FairnessFooter } from "./components/FairnessFooter.tsx";
import { JurorRollCall } from "./components/JurorRollCall.tsx";
import { SourcesSection } from "./components/SourcesSection.tsx";
import { TrendChart } from "./components/TrendChart.tsx";
import { VerdictSection } from "./components/VerdictSection.tsx";
import {
  buildCaseQuery,
  parseCaseQuery,
  presetsForCategories,
  type CasePreset,
  type CaseSelection,
} from "./presets.ts";

const PARTIAL_LABEL: Record<string, string> = {
  trend: "주차별 순위 추이",
  sources: "인용 출처 그래프",
  exhibits: "질문별 AI 답변 원문",
};

export function App() {
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [catalogWeek, setCatalogWeek] = useState<string | null>(null);
  const [dataMode, setDataMode] = useState<DataMode>("demo");
  const [bootError, setBootError] = useState<ApiClientError | null>(null);
  const [booting, setBooting] = useState(true);

  const [selection, setSelection] = useState<CaseSelection | null>(() =>
    typeof window !== "undefined" ? parseCaseQuery(window.location.search) : null,
  );
  const [availableCandidates, setAvailableCandidates] = useState<CandidateOption[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);

  const [caseFile, setCaseFile] = useState<CaseFile | null>(null);
  const [caseLoading, setCaseLoading] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);
  const [caseError, setCaseError] = useState<ApiClientError | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [copied, setCopied] = useState(false);

  const presets = useMemo(() => presetsForCategories(categories), [categories]);

  const applySelection = useCallback((next: CaseSelection, replace = false) => {
    setSelection(next);
    if (typeof window !== "undefined") {
      const qs = buildCaseQuery(next);
      const nextUrl = `${window.location.pathname}${qs}`;
      if (replace) window.history.replaceState(null, "", nextUrl);
      else window.history.pushState(null, "", nextUrl);
    }
  }, []);

  // 초기 카테고리 목록 및 서버 상태 로드
  useEffect(() => {
    const ctrl = new AbortController();
    setBooting(true);
    setBootError(null);

    Promise.all([fetchCategories(ctrl.signal), fetchStatus(ctrl.signal).catch(() => null)])
      .then(([catRes, stRes]) => {
        setCategories(catRes.categories);
        setCatalogWeek(catRes.week);
        setDataMode(catRes.dataMode);
        if (stRes) setStatus(stRes);

        const fromUrl = parseCaseQuery(window.location.search);
        if (fromUrl) {
          setSelection(fromUrl);
        } else {
          const initialPresets = presetsForCategories(catRes.categories);
          const first = initialPresets[0];
          if (first) {
            applySelection({ categoryKey: first.categoryKey, candidates: first.candidates }, true);
          } else if (catRes.categories[0]) {
            applySelection({ categoryKey: catRes.categories[0].key, candidates: [] }, true);
          }
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setBootError(
          err instanceof ApiClientError
            ? err
            : new ApiClientError(500, { code: "INIT_FAILED", message: "초기 분야 목록을 불러오지 못했습니다." }),
        );
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setBooting(false);
      });

    return () => ctrl.abort();
  }, [applySelection, reloadNonce]);

  // 브라우저 뒤로가기/앞으로가기 동기화
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseCaseQuery(window.location.search);
      if (parsed) {
        setSelection(parsed);
      } else if (presets[0]) {
        setSelection({ categoryKey: presets[0].categoryKey, candidates: presets[0].candidates });
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [presets]);

  // 선택된 카테고리의 후보 순위 목록 로드
  useEffect(() => {
    if (!selection?.categoryKey) return;
    const ctrl = new AbortController();
    setCandidatesLoading(true);

    fetchCandidates(selection.categoryKey, ctrl.signal)
      .then((res) => {
        setAvailableCandidates(res.candidates);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setAvailableCandidates([]);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setCandidatesLoading(false);
      });

    return () => ctrl.abort();
  }, [selection?.categoryKey]);

  // 사건 파일(/api/case) 로드
  const needsMoreCandidates = selection !== null && selection.candidates.length === 1;

  useEffect(() => {
    if (!selection?.categoryKey) return;
    if (selection.candidates.length === 1) {
      setCaseError(null);
      setCaseLoading(false);
      setSlowNotice(false);
      return;
    }

    const ctrl = new AbortController();
    setCaseLoading(true);
    setCaseError(null);
    setSlowNotice(false);

    const slowTimer = window.setTimeout(() => {
      if (!ctrl.signal.aborted) setSlowNotice(true);
    }, 800);

    fetchCaseFile(selection.categoryKey, selection.candidates, ctrl.signal)
      .then((res) => {
        setCaseFile(res);
        setDataMode(res.dataMode);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setCaseFile(null);
        setCaseError(
          err instanceof ApiClientError
            ? err
            : new ApiClientError(500, { code: "CASE_ERROR", message: "사건 기록을 불러오는 중 문제가 생겼습니다." }),
        );
      })
      .finally(() => {
        window.clearTimeout(slowTimer);
        if (!ctrl.signal.aborted) {
          setCaseLoading(false);
          setSlowNotice(false);
        }
      });

    return () => {
      window.clearTimeout(slowTimer);
      ctrl.abort();
    };
  }, [selection, reloadNonce]);

  const handleSelectPreset = (preset: CasePreset) => {
    applySelection({ categoryKey: preset.categoryKey, candidates: preset.candidates });
  };

  const handleChangeCategory = (nextKey: string) => {
    if (nextKey === selection?.categoryKey) return;
    setAvailableCandidates([]);
    applySelection({ categoryKey: nextKey, candidates: [] });
  };

  const handleChangeCandidates = (nextCandidates: string[]) => {
    if (!selection) return;
    applySelection({ categoryKey: selection.categoryKey, candidates: nextCandidates });
  };

  const handlePickSearchBrand = (targetCategoryKey: string, brandToken: string) => {
    fetchCandidates(targetCategoryKey)
      .then((res) => {
        const topTokens = res.candidates
          .map((c) => c.slug ?? c.id)
          .filter((tok) => tok !== brandToken)
          .slice(0, 2);
        applySelection({
          categoryKey: targetCategoryKey,
          candidates: [brandToken, ...topTokens],
        });
      })
      .catch(() => {
        applySelection({ categoryKey: targetCategoryKey, candidates: [] });
      });
  };

  const handleAddAlternative = (slugOrId: string) => {
    if (!selection || !caseFile) return;
    const currentTokens = caseFile.candidates.map((c) => c.slug ?? c.id);
    if (currentTokens.includes(slugOrId)) return;
    const nextTokens =
      currentTokens.length >= 4 ? [...currentTokens.slice(0, 3), slugOrId] : [...currentTokens, slugOrId];
    applySelection({ categoryKey: selection.categoryKey, candidates: nextTokens });
  };

  const handleShareUrl = () => {
    if (typeof window === "undefined") return;
    const currentSelection: CaseSelection | null = selection
      ? {
          categoryKey: selection.categoryKey,
          candidates:
            selection.candidates.length > 0
              ? selection.candidates
              : (caseFile?.candidates.map((c) => c.slug ?? c.id) ?? []),
        }
      : null;
    if (currentSelection) {
      window.history.replaceState(null, "", `${window.location.pathname}${buildCaseQuery(currentSelection)}`);
    }
    const shareHref = window.location.href;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareHref).then(
        () => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2200);
        },
        () => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2200);
        },
      );
    } else {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const resetToDefaultPreset = () => {
    const first = presets[0];
    if (first) {
      applySelection({ categoryKey: first.categoryKey, candidates: first.candidates });
    } else if (categories[0]) {
      applySelection({ categoryKey: categories[0].key, candidates: [] });
    }
  };

  return (
    <div className="page-shell">
      <div className="dossier-container">
        <CaseHeader
          week={caseFile?.week ?? null}
          fallbackWeek={catalogWeek}
          dataMode={caseFile?.dataMode ?? dataMode}
          status={status}
          categoryUrl={caseFile?.category.genrankUrl}
        />

        {bootError ? (
          <section className="status-card status-card--error" role="alert" data-testid="boot-error-card">
            <span className="chapter-tag">연결 오류 ({bootError.code})</span>
            <h2 className="status-card__title">분야 목록을 불러오지 못했습니다</h2>
            <p className="status-card__desc">{bootError.message}</p>
            {bootError.retryAfter ? (
              <p className="status-card__hint">약 {bootError.retryAfter}초 뒤에 다시 시도해 주세요.</p>
            ) : null}
            <div className="status-card__actions">
              <button type="button" className="btn-primary" onClick={() => setReloadNonce((n) => n + 1)}>
                다시 불러오기
              </button>
            </div>
          </section>
        ) : null}

        {!bootError && categories.length > 0 && selection ? (
          <DocketPicker
            categories={categories}
            presets={presets}
            categoryKey={selection.categoryKey}
            selectedCandidates={selection.candidates}
            availableCandidates={availableCandidates}
            candidatesLoading={candidatesLoading}
            onSelectPreset={handleSelectPreset}
            onChangeCategory={handleChangeCategory}
            onChangeCandidates={handleChangeCandidates}
            onPickSearchBrand={handlePickSearchBrand}
            onShareUrl={handleShareUrl}
            copied={copied}
          />
        ) : null}

        {booting || (caseLoading && !caseFile) ? (
          <section className="status-card" aria-live="polite" data-testid="loading-card">
            <span className="chapter-tag">심리 준비 중</span>
            <h2 className="status-card__title">배심원단 표결과 답변 증거물을 정리하고 있습니다</h2>
            <p className="status-card__desc">
              {slowNotice
                ? "GenRank.com 주간 매트릭스, 8주 순위 기록, 실제 AI 답변 원문을 차례로 대조하고 있습니다. 잠시만 기다려 주세요."
                : "최근 4주 누적 응답과 인용 출처를 대조하는 중입니다."}
            </p>
          </section>
        ) : null}

        {needsMoreCandidates ? (
          <section className="status-card status-card--warn" role="status" data-testid="too-few-candidates-card">
            <span className="chapter-tag">후보 추가 필요</span>
            <h2 className="status-card__title">비교할 후보를 한 곳 더 골라 주세요</h2>
            <p className="status-card__desc">
              배심원 평결문은 두 곳에서 네 곳 사이의 브랜드를 나란히 올려놓았을 때 열립니다. 위 후보 목록에서 비교할
              브랜드를 한 곳 더 누르거나 기본 상위 3곳으로 심리를 열어 주세요.
            </p>
            <div className="status-card__actions">
              <button type="button" className="btn-primary" onClick={() => handleChangeCandidates([])}>
                이 분야 상위 3곳으로 심리 열기
              </button>
            </div>
          </section>
        ) : null}

        {!needsMoreCandidates && caseError ? (
          <section className="status-card status-card--error" role="alert" data-testid="case-error-card">
            <span className="chapter-tag">사건 심리 보류 ({caseError.code})</span>
            <h2 className="status-card__title">요청하신 사건 기록을 열 수 없습니다</h2>
            <p className="status-card__desc">{caseError.message}</p>
            {caseError.retryAfter ? (
              <p className="status-card__hint">
                호출 한도 보호 대기 시간: 약 <strong>{caseError.retryAfter}초</strong> 뒤 자동으로 풀립니다.
              </p>
            ) : null}
            <div className="status-card__actions">
              <button type="button" className="btn-primary" onClick={resetToDefaultPreset}>
                대표 사건으로 돌아가기
              </button>
              <button type="button" className="btn-secondary" onClick={() => setReloadNonce((n) => n + 1)}>
                다시 시도
              </button>
            </div>
          </section>
        ) : null}

        {!needsMoreCandidates && !caseError && caseFile ? (
          <main className={`dossier-body ${caseLoading ? "dossier-body--refreshing" : ""}`}>
            {caseLoading ? (
              <div className="refresh-banner" role="status">
                새 사건 기록을 불러오는 중입니다...
              </div>
            ) : null}

            {caseFile.notFound.length > 0 ? (
              <div className="alert-banner alert-banner--warn" role="status" data-testid="not-found-banner">
                <strong>제외된 후보 안내:</strong> 요청하신 후보 중 이 분야 측정 기록에 없는 항목(
                <code>{caseFile.notFound.join(", ")}</code>)은 빼고 나머지 후보로 평결했습니다.
              </div>
            ) : null}

            {caseFile.partial.length > 0 ? (
              <div className="alert-banner alert-banner--info" role="status" data-testid="partial-banner">
                <strong>일부 보조 기록 생략:</strong>{" "}
                {caseFile.partial.map((p) => PARTIAL_LABEL[p] ?? p).join(", ")} 응답을 이번 요청에서 읽지 못해 확보된
                4주 매트릭스를 기준으로 평결했습니다.
              </div>
            ) : null}

            <VerdictSection caseFile={caseFile} />

            <JurorRollCall jurors={caseFile.jurors} votes={caseFile.votes} candidates={caseFile.candidates} />

            <TrendChart
              candidates={caseFile.candidates}
              evidence={caseFile.evidence}
              partial={caseFile.partial.includes("trend")}
            />

            <SourcesSection
              candidates={caseFile.candidates}
              evidence={caseFile.evidence}
              partial={caseFile.partial.includes("sources")}
            />

            <ExhibitsSection
              candidates={caseFile.candidates}
              evidence={caseFile.evidence}
              alternatives={caseFile.alternatives}
              partial={caseFile.partial.includes("exhibits")}
              onAddAlternative={handleAddAlternative}
            />
          </main>
        ) : null}

        <FairnessFooter dataMode={caseFile?.dataMode ?? dataMode} fetchedAt={caseFile?.fetchedAt ?? null} />
      </div>
    </div>
  );
}
