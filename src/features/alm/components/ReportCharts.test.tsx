import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ControlChartCard } from "./ReportCharts";

describe("ControlChartCard", () => {
  it("시작 시점을 모르는 완료 이슈가 있으면 뺐다고 알리고, 완료가 없다고 말하지 않는다", () => {
    render(<ControlChartCard chart={{ points: [], averageDays: null, unknownCount: 3 }} onOpen={() => {}} />);
    expect(screen.getByText(/모르는 완료 이슈 3건은 차트와 평균에서 뺐습니다/)).toBeInTheDocument();
    expect(screen.queryByText(/완료된 이슈가 없습니다/)).not.toBeInTheDocument();
  });
});
