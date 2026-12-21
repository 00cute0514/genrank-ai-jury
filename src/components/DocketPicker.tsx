import { useEffect, useId, useState } from "react";
import type { CandidateOption, CategoryOption, SearchHit } from "../../shared/casefile.ts";
import { josa } from "../../shared/josa.ts";
import { fetchSearch } from "../api-client.ts";
import type { CasePreset } from "../presets.ts";

interface DocketPickerProps {
  categories: CategoryOption[];
  presets: CasePreset[];
  categoryKey: string;
  selectedCandidates: string[];
  availableCandidates: CandidateOption[];
  candidatesLoading: boolean;
  onSelectPreset: (preset: CasePreset) => void;
  onChangeCategory: (categoryKey: string) => void;
  onChangeCandidates: (candidates: string[]) => void;
  onPickSearchBrand: (targetCategoryKey: string, brandToken: string) => void;
  onShareUrl: () => void;
  copied: boolean;
}

const MAX_PICK = 4;

function rankDeltaText(rank: number, previousRank: number | null): { text: string; tone: "up" | "down" | "flat" } {
  if (previousRank === null) return { text: "신규", tone: "up" };
  const diff = previousRank - rank;
  if (diff > 0) return { text: `+${diff}`, tone: "up" };
  if (diff < 0) return { text: `${diff}`, tone: "down" };
  return { text: "유지", tone: "flat" };
}

function matchesSelection(candidate: CandidateOption, selected: string[]): number {
  return selected.findIndex((s) => s === candidate.id || (candidate.slug !== null && s === candidate.slug));
}

export function DocketPicker({
  categories,
  presets,
  categoryKey,
  selectedCandidates,
  availableCandidates,
  candidatesLoading,
  onSelectPreset,
  onChangeCategory,
  onChangeCandidates,
  onPickSearchBrand,
  onShareUrl,
  copied,
}: DocketPickerProps) {
  const selectId = useId();
  const searchId = useId();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchHits([]);
      setSearching(false);
      setSearchMessage(null);
      return;
    }
    const ctrl = new AbortController();
    setSearching(true);
    setSearchMessage(null);
    const timer = window.setTimeout(() => {
      fetchSearch(trimmed, ctrl.signal)
        .then((res) => {
          setSearchHits(res.hits);
          if (res.hits.length === 0) {
            setSearchMessage(`"${trimmed}"에 해당하는 브랜드를 찾지 못했습니다.`);
          }
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setSearchHits([]);
          setSearchMessage("검색 결과를 불러오지 못했습니다.");
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setSearching(false);
        });
    }, 200);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [searchQuery]);

  const isPresetActive = (preset: CasePreset): boolean => {
    if (preset.categoryKey !== categoryKey) return false;
    if (preset.candidates.length === 0) return selectedCandidates.length === 0;
    const currentTokens =
      selectedCandidates.length > 0
        ? selectedCandidates
        : availableCandidates.slice(0, 3).map((c) => c.slug ?? c.id);
    if (currentTokens.length !== preset.candidates.length) return false;
    return preset.candidates.every((slug) =>
      currentTokens.some((tok) => {
        if (tok === slug) return true;
        const found = availableCandidates.find((c) => c.id === tok || c.slug === tok);
        return found ? found.slug === slug || found.id === slug : false;
      }),
    );
  };

  const resolvedSelected = (): string[] => {
    if (selectedCandidates.length > 0) return selectedCandidates;
    return availableCandidates.slice(0, 3).map((c) => c.slug ?? c.id);
  };

  const toggleCandidate = (cand: CandidateOption) => {
    const token = cand.slug ?? cand.id;
    const current = resolvedSelected();
    const idx = current.findIndex((s) => s === cand.id || (cand.slug !== null && s === cand.slug));
    if (idx >= 0) {
      onChangeCandidates(current.filter((_, i) => i !== idx));
      return;
    }
    if (current.length >= MAX_PICK) {
      // 4곳이 모두 찼을 때 새 후보를 누르면 마지막 후보 자리에 교체해 바로 비교할 수 있게 한다
      onChangeCandidates([...current.slice(0, MAX_PICK - 1), token]);
      return;
    }
    onChangeCandidates([...current, token]);
  };

  const handlePickSearchHit = (hit: SearchHit, targetCategoryKey: string) => {
    const token = hit.slug ?? hit.id;
    setSearchQuery("");
    setSearchHits([]);
    setSearchMessage(null);

    if (targetCategoryKey === categoryKey) {
      const current = resolvedSelected();
      if (current.some((s) => s === hit.id || (hit.slug !== null && s === hit.slug))) return;
      if (current.length >= MAX_PICK) {
        onChangeCandidates([...current.slice(0, MAX_PICK - 1), token]);
      } else {
        onChangeCandidates([...current, token]);
      }
      return;
    }

    // 다른 카테고리의 브랜드를 골랐을 때는 해당 카테고리의 상위 브랜드와 묶어 즉시 심리를 연다
    onPickSearchBrand(targetCategoryKey, token);
  };

  const activeTokens = resolvedSelected();

  return (
    <section className="docket-panel" aria-label="사건 접수 및 후보 선택">
      <div className="docket-panel__section">
        <div className="docket-panel__heading-row">
          <h2 className="docket-panel__label">대표 사건 바로 열기</h2>
          <span className="docket-panel__hint">설명 없이 눌러서 평결과 증거 원문을 바로 확인해 보세요</span>
        </div>
        <div className="preset-grid" role="group" aria-label="대표 예시 사건">
          {presets.map((preset) => {
            const active = isPresetActive(preset);
            return (
              <button
                key={preset.id}
                type="button"
                className={`preset-card ${active ? "preset-card--active" : ""}`}
                aria-pressed={active}
                onClick={() => onSelectPreset(preset)}
                data-testid={`preset-${preset.id}`}
              >
                <span className="preset-card__badge">{preset.badge}</span>
                <strong className="preset-card__title">{preset.title}</strong>
                <span className="preset-card__caption">{preset.caption}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="docket-panel__divider" aria-hidden="true" />

      <div className="docket-panel__controls">
        <div className="field-group">
          <label className="field-label" htmlFor={selectId}>
            1. 비교할 분야 선택
          </label>
          <select
            id={selectId}
            className="field-select"
            value={categoryKey}
            onChange={(e) => onChangeCategory(e.target.value)}
            data-testid="category-select"
          >
            {!categories.some((c) => c.key === categoryKey) && categoryKey ? (
              <option value={categoryKey}>선택된 분야 ({categoryKey})</option>
            ) : null}
            {categories.map((cat) => (
              <option key={cat.key} value={cat.key}>
                {cat.parentName ? `${cat.parentName} / ` : ""}
                {cat.name} (브랜드 {cat.brands}곳, 질문 {cat.questions}개)
              </option>
            ))}
          </select>
        </div>

        <div className="field-group field-group--search">
          <label className="field-label" htmlFor={searchId}>
            브랜드 이름으로 빠르게 찾기
          </label>
          <div className="search-box">
            <input
              id={searchId}
              type="search"
              className="field-input"
              placeholder="브랜드 또는 별칭 2자 이상 (예: 에어린, 바삭, 정수기)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              data-testid="brand-search-input"
            />
            {searchQuery ? (
              <button
                type="button"
                className="search-box__clear"
                onClick={() => {
                  setSearchQuery("");
                  setSearchHits([]);
                  setSearchMessage(null);
                }}
                aria-label="검색어 지우기"
              >
                지우기
              </button>
            ) : null}
          </div>

          {searching || searchHits.length > 0 || searchMessage ? (
            <div className="search-dropdown" role="region" aria-label="브랜드 검색 결과" data-testid="search-results">
              {searching ? <p className="search-dropdown__empty">검색 중입니다...</p> : null}
              {!searching && searchMessage ? <p className="search-dropdown__empty">{searchMessage}</p> : null}
              {!searching &&
                searchHits.map((hit) => {
                  const primaryCat = hit.categories[0];
                  return (
                    <div key={hit.id} className="search-hit">
                      <div className="search-hit__info">
                        <strong>{hit.name}</strong>
                        {primaryCat ? <span className="search-hit__cat">{primaryCat.name}</span> : null}
                      </div>
                      <div className="search-hit__actions">
                        {hit.categories.map((cat) => (
                          <button
                            key={cat.key}
                            type="button"
                            className="btn-mini"
                            onClick={() => handlePickSearchHit(hit, cat.key)}
                          >
                            {cat.key === categoryKey ? `${josa(hit.name, "을를")} 후보에 추가` : `${cat.name} 사건 열기`}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
            </div>
          ) : null}
        </div>
      </div>

      <div className="docket-panel__candidates">
        <div className="docket-panel__heading-row">
          <div>
            <span className="field-label">2. 심리에 올릴 브랜드 후보 고르기 (2~4곳)</span>
            <span className="docket-panel__subhint">
              현재 <strong>{activeTokens.length}곳</strong> 선택됨 — 4곳이 찼을 때 새 후보를 누르면 마지막 후보와 교체됩니다
            </span>
          </div>
          <div className="docket-panel__actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onChangeCandidates([])}
              disabled={selectedCandidates.length === 0}
            >
              상위 3곳 기본값
            </button>
            <button
              type="button"
              className="btn-secondary btn-secondary--ink"
              onClick={onShareUrl}
              data-testid="share-url-button"
            >
              {copied ? "사건 주소 복사됨" : "사건 주소 복사"}
            </button>
          </div>
        </div>

        {candidatesLoading && availableCandidates.length === 0 ? (
          <p className="candidate-loading">이 분야의 순위 후보를 불러오는 중입니다...</p>
        ) : (
          <div className="candidate-chips" role="group" aria-label="비교 후보 브랜드 목록">
            {availableCandidates.map((cand) => {
              const slot = matchesSelection(cand, activeTokens);
              const picked = slot >= 0;
              const delta = rankDeltaText(cand.rank, cand.previousRank);
              return (
                <button
                  key={cand.id}
                  type="button"
                  className={`cand-chip ${picked ? `cand-chip--picked cand-chip--c${slot}` : ""}`}
                  aria-pressed={picked}
                  onClick={() => toggleCandidate(cand)}
                  title={
                    picked
                      ? `${josa(cand.name, "을를")} 비교 후보에서 제외`
                      : `${josa(cand.name, "을를")} 비교 후보에 추가`
                  }
                  data-testid={`cand-chip-${cand.slug ?? cand.id}`}
                >
                  <span className="cand-chip__rank">{cand.rank}위</span>
                  <span className="cand-chip__name">{cand.name}</span>
                  <span className={`cand-chip__delta cand-chip__delta--${delta.tone}`}>{delta.text}</span>
                  {picked ? <span className="cand-chip__slot">후보 {slot + 1}</span> : null}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
