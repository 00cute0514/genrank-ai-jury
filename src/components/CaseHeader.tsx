import type { DataMode, ServiceStatus, WeekInfo } from "../../shared/casefile.ts";
import { nextSundayKst, weekLabel, windowLabel } from "../../shared/week.ts";

interface CaseHeaderProps {
  week: WeekInfo | null;
  fallbackWeek: string | null;
  dataMode: DataMode;
  status: ServiceStatus | null;
  categoryUrl?: string;
}

const MODE_LABEL: Record<DataMode, string> = {
  live: "실시간 API 응답",
  cache: "캐시된 API 응답",
  stale: "지연 보호 응답(이전 계산본)",
  demo: "예시 데이터(키 미설정)",
};

export function CaseHeader({ week, fallbackWeek, dataMode, status, categoryUrl }: CaseHeaderProps) {
  const activeWeek = week?.weekStart || fallbackWeek;
  const nextRefresh = nextSundayKst(new Date());
  const sourceHref = dataMode === "demo" ? "https://www.genrank.com/ko-kr" : (categoryUrl ?? "https://www.genrank.com/ko-kr");

  return (
    <header className="masthead">
      <div className="masthead__eyebrow">
        <div className="masthead__meta-group">
          <span className="masthead__doc-code">사건 기록부 / AI 추천 비교 심리</span>
          {activeWeek ? (
            <span className="masthead__week" data-testid="header-week">
              <strong>{activeWeek} 측정 주</strong>
              <span className="masthead__sep">/</span>
              <span>{weekLabel(activeWeek)}</span>
              {week?.windowFrom ? (
                <>
                  <span className="masthead__sep">/</span>
                  <span>4주 누적 창 {windowLabel(week.windowFrom, activeWeek)}</span>
                </>
              ) : null}
              {week?.methodologyVersion ? (
                <>
                  <span className="masthead__sep">/</span>
                  <span>방법론 v{week.methodologyVersion}</span>
                </>
              ) : null}
            </span>
          ) : (
            <span className="masthead__week">측정 주 확인 중</span>
          )}
        </div>

        <div className="masthead__right">
          <span className={`mode-badge mode-badge--${dataMode}`} data-testid="data-mode-badge">
            {MODE_LABEL[dataMode]}
          </span>
          <a
            className="source-stamp"
            href={sourceHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="header-source-link"
          >
            출처: GenRank.com
            <svg className="icon-ext" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M3.5 2.5h6v6M9.2 2.8L2.5 9.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </a>
        </div>
      </div>

      <div className="masthead__rule-double" aria-hidden="true" />

      <div className="masthead__title-row">
        <div className="masthead__brand">
          <p className="masthead__kicker">구매와 계약 직전, 여러 AI 탭을 일일이 열어 물어보는 대신</p>
          <h1 className="masthead__title">AI 배심원단</h1>
        </div>
        <p className="masthead__lead">
          망설이는 브랜드 후보 <strong>2~4곳</strong>을 올려놓으면 주요 AI 서비스 여섯 곳이 최근 4주 동안 누구를 얼마나 자주,
          어떤 출처를 근거로 추천했는지 한 장의 법정 평결문과 실제 답변 원문으로 대조합니다.
        </p>
      </div>

      {dataMode === "demo" ? (
        <div className="notice-strip notice-strip--demo" role="status" data-testid="demo-notice">
          <strong>예시 데이터 안내:</strong> 현재 서버에 <code>GENRANK_API_KEY</code>가 설정되지 않아 가상의 브랜드와 문장으로
          구성된 OpenAPI v2.11.1 규격 데이터를 보여 드리고 있습니다. 키를 연결하면 즉시 실제 GenRank.com 주간 지수(다음 갱신 기준일{" "}
          {nextRefresh})로 동작합니다.
        </div>
      ) : status?.quota.dayRemaining !== null && status?.quota ? (
        <div className="notice-strip notice-strip--live" role="status">
          <strong>실시간 지수 연결됨:</strong> 주간 순위는 매주 일요일(다음 갱신 {nextRefresh}) 새로 측정되며, 서버가 응답을 저장해
          두어 호출 한도(남은 일간 한도 {status.quota.dayRemaining}건)를 보호합니다.
        </div>
      ) : null}
    </header>
  );
}
