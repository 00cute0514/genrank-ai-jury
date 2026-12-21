import type { DataMode } from "../../shared/casefile.ts";

interface FairnessFooterProps {
  dataMode: DataMode;
  fetchedAt: string | null;
}

export function FairnessFooter({ dataMode, fetchedAt }: FairnessFooterProps) {
  return (
    <footer className="fairness-footer" data-testid="fairness-footer">
      <div className="fairness-footer__rule" aria-hidden="true" />
      <div className="fairness-footer__grid">
        <div>
          <h2 className="fairness-footer__title">공정성 및 데이터 한계 안내</h2>
          <p className="fairness-footer__text">
            이 화면의 평결과 숫자는 제품이나 서비스의 실제 품질, 판매량, 안전성, 고객 만족도를 평가하거나 보증하지
            않습니다. GenRank.com이 정해진 주기로 주요 AI 서비스에 동일한 질문을 묻고 그 답변에 브랜드가 언급된 빈도와
            인용 출처를 집계한 측정 기록을 비교 형식으로 재구성한 것이며, 구매나 계약을 권유하는 전문 조언이 아닙니다.
          </p>
        </div>
        <div>
          <h2 className="fairness-footer__title">호출 한도 보호 및 출처 고지</h2>
          <p className="fairness-footer__text">
            한국어 지수는 매주 일요일(KST) 갱신되므로 서버가 API 응답을 캐시하고 ETag 조건부 요청으로 한도를 보호합니다.
            어떤 브랜드도 비용을 내고 GenRank.com 순위에 오르거나 순위를 바꿀 수 없습니다.
          </p>
          <div className="fairness-footer__links">
            <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer">
              <strong>출처: GenRank.com</strong>
            </a>
            <a href="https://www.genrank.com/methodology?hl=ko" target="_blank" rel="noopener noreferrer">
              측정 방법론
            </a>
            <a href="https://www.genrank.com/governance?hl=ko" target="_blank" rel="noopener noreferrer">
              거버넌스 원칙
            </a>
            <a href="https://www.genrank.com/data" target="_blank" rel="noopener noreferrer">
              데이터 및 API
            </a>
          </div>
          {fetchedAt ? (
            <p className="fairness-footer__timestamp">
              응답 모드: {dataMode.toUpperCase()} / 기준 시각: {fetchedAt}
            </p>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
