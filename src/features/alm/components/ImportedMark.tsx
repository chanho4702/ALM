import { Lozenge } from "@chanho/react";
import { Import } from "lucide-react";
import { ValueWithIcon } from "./ValueWithIcon";
import "./importedMark.css";

/** 다른 도구에서 가져온 글의 "가져옴" 표시 — 이름이 우리 구성원이 아니라 원본에 적힌 이름이라는 뜻 */
export function ImportedMark() {
  return (
    <span className="imported-mark" title="다른 도구에서 가져온 글입니다. 우리 구성원과 짝짓지 않은 원래 이름입니다">
      <ValueWithIcon icon={<Import size={14} aria-hidden />}>
        <Lozenge appearance="neutral">가져옴</Lozenge>
      </ValueWithIcon>
    </span>
  );
}
