# Third-Party Notices — alm-front

이 문서는 `alm-front`의 **운영 번들에 포함되는 서드파티 의존성**(devDependencies 제외)과 라이선스 목록이다.
각 패키지의 저작권 고지와 라이선스 전문은 해당 패키지 배포본(`node_modules/<패키지>/LICENSE`)과 아래 홈페이지에 있다.

- 생성: `infra-settings/scripts/notices/New-FrontendNotices.ps1` (기준 `pnpm-lock.yaml` sha256 `d739bdc94a1d`)
- 패키지 수: 249 (2026-12-12 `@tiptap/extension-table`·`-table-row`·`-table-cell`·`-table-header` 2.27.2, 2026-12-12 `@dagrejs/dagre`·`@dagrejs/graphlib` 제거, 2026-10-24 `@tiptap/extension-task-list`·`@tiptap/extension-task-item` 2.27.2, 2026-12-12 `pretendard` 1.3.9 수동 추가 — 다음 생성 때 lock 해시와 함께 갱신)
- 상표: Jira, Confluence, Atlassian은 Atlassian Pty Ltd의 상표이며 본 제품은 Atlassian과 무관합니다.

## 검토 필요 (카피레프트·소스공개·비자유·미확인 라이선스)

해당 없음.

## 라이선스별 요약

| 라이선스 | 패키지 수 |
|---|---|
| 0BSD | 1 |
| BSD-2-Clause | 1 |
| BSD-3-Clause | 1 |
| ISC | 17 |
| MIT | 226 |
| MIT AND ISC | 1 |
| OFL-1.1 | 1 |
| Python-2.0 | 1 |

## 0BSD

| 패키지 | 버전 | 저자 | 홈페이지 |
|---|---|---|---|
| tslib | 2.8.1 | Microsoft Corp. | https://www.typescriptlang.org/ |

## BSD-2-Clause

| 패키지 | 버전 | 저자 | 홈페이지 |
|---|---|---|---|
| entities | 4.5.0 | Felix Boehm | https://github.com/fb55/entities#readme |

## BSD-3-Clause

| 패키지 | 버전 | 저자 | 홈페이지 |
|---|---|---|---|
| d3-ease | 3.0.1 | Mike Bostock | https://d3js.org/d3-ease/ |

## OFL-1.1

글꼴(woff2)을 수정 없이 번들에 넣어 배포한다. OFL은 글꼴 단독 판매만 금하며, 라이선스 전문과 저작권 고지는
`node_modules/pretendard/dist/LICENSE.txt`에 있다(빌드 CSS는 주석이 압축으로 빠지므로 이 문서가 고지 자리다).

| 패키지 | 버전 | 저자 | 홈페이지 |
|---|---|---|---|
| pretendard | 1.3.9 | Kil Hyung-jin (Reserved Font Name Pretendard) | https://github.com/orioncactus/pretendard |

## ISC

| 패키지 | 버전 | 저자 | 홈페이지 |
|---|---|---|---|
| d3-array | 3.2.4 | Mike Bostock | https://d3js.org/d3-array/ |
| d3-color | 3.1.0 | Mike Bostock | https://d3js.org/d3-color/ |
| d3-dispatch | 3.0.1 | Mike Bostock | https://d3js.org/d3-dispatch/ |
| d3-drag | 3.0.0 | Mike Bostock | https://d3js.org/d3-drag/ |
| d3-format | 3.1.2 | Mike Bostock | https://d3js.org/d3-format/ |
| d3-interpolate | 3.0.1 | Mike Bostock | https://d3js.org/d3-interpolate/ |
| d3-path | 3.1.0 | Mike Bostock | https://d3js.org/d3-path/ |
| d3-scale | 4.0.2 | Mike Bostock | https://d3js.org/d3-scale/ |
| d3-selection | 3.0.0 | Mike Bostock | https://d3js.org/d3-selection/ |
| d3-shape | 3.2.0 | Mike Bostock | https://d3js.org/d3-shape/ |
| d3-time | 3.1.0 | Mike Bostock | https://d3js.org/d3-time/ |
| d3-time-format | 4.1.0 | Mike Bostock | https://d3js.org/d3-time-format/ |
| d3-timer | 3.0.1 | Mike Bostock | https://d3js.org/d3-timer/ |
| d3-transition | 3.0.1 | Mike Bostock | https://d3js.org/d3-transition/ |
| d3-zoom | 3.0.0 | Mike Bostock | https://d3js.org/d3-zoom/ |
| internmap | 2.0.3 | Mike Bostock | https://github.com/mbostock/internmap/ |
| lucide-react | 1.35.0 | Eric Fennis | https://lucide.dev |

## MIT

| 패키지 | 버전 | 저자 | 홈페이지 |
|---|---|---|---|
| @chanho4702/org-admin | 0.3.0 |  | https://github.com/chanho4702/design-system#readme |
| @chanho4702/react | 0.12.0 |  | https://github.com/chanho4702/design-system#readme |
| @chanho4702/tokens | 0.5.1 |  | https://github.com/chanho4702/design-system#readme |
| @dnd-kit/accessibility | 3.1.1 | Claudéric Demers | https://github.com/clauderic/dnd-kit#readme |
| @dnd-kit/core | 6.3.1 | Claudéric Demers | https://github.com/clauderic/dnd-kit#readme |
| @dnd-kit/sortable | 10.0.0 | Claudéric Demers | https://github.com/clauderic/dnd-kit#readme |
| @dnd-kit/utilities | 3.2.2 | Claudéric Demers | https://github.com/clauderic/dnd-kit#readme |
| @floating-ui/core | 1.7.5 | atomiks | https://floating-ui.com |
| @floating-ui/dom | 1.7.6 | atomiks | https://floating-ui.com |
| @floating-ui/react-dom | 2.1.8 | atomiks | https://floating-ui.com/docs/react-dom |
| @floating-ui/utils | 0.2.11 | atomiks | https://floating-ui.com |
| @popperjs/core | 2.11.8 | Federico Zivolo | https://github.com/popperjs/popper-core#readme |
| @radix-ui/number | 1.1.2 |  | https://radix-ui.com/primitives |
| @radix-ui/primitive | 1.1.5 |  | https://radix-ui.com/primitives |
| @radix-ui/react-accessible-icon | 1.1.11 |  | https://radix-ui.com/primitives |
| @radix-ui/react-accordion | 1.2.16 |  | https://radix-ui.com/primitives |
| @radix-ui/react-alert-dialog | 1.1.19 |  | https://radix-ui.com/primitives |
| @radix-ui/react-arrow | 1.1.11 |  | https://radix-ui.com/primitives |
| @radix-ui/react-aspect-ratio | 1.1.11 |  | https://radix-ui.com/primitives |
| @radix-ui/react-avatar | 1.2.2 |  | https://radix-ui.com/primitives |
| @radix-ui/react-checkbox | 1.3.7 |  | https://radix-ui.com/primitives |
| @radix-ui/react-collapsible | 1.1.16 |  | https://radix-ui.com/primitives |
| @radix-ui/react-collection | 1.1.12 |  | https://radix-ui.com/primitives |
| @radix-ui/react-compose-refs | 1.1.3 |  | https://radix-ui.com/primitives |
| @radix-ui/react-context | 1.2.0 |  | https://radix-ui.com/primitives |
| @radix-ui/react-context-menu | 2.3.3 |  | https://radix-ui.com/primitives |
| @radix-ui/react-dialog | 1.1.19 |  | https://radix-ui.com/primitives |
| @radix-ui/react-direction | 1.1.2 |  | https://radix-ui.com/primitives |
| @radix-ui/react-dismissable-layer | 1.1.15 |  | https://radix-ui.com/primitives |
| @radix-ui/react-dropdown-menu | 2.1.20 |  | https://radix-ui.com/primitives |
| @radix-ui/react-focus-guards | 1.1.4 |  | https://radix-ui.com/primitives |
| @radix-ui/react-focus-scope | 1.1.12 |  | https://radix-ui.com/primitives |
| @radix-ui/react-form | 0.1.12 |  | https://radix-ui.com/primitives |
| @radix-ui/react-hover-card | 1.1.19 |  | https://radix-ui.com/primitives |
| @radix-ui/react-id | 1.1.2 |  | https://radix-ui.com/primitives |
| @radix-ui/react-label | 2.1.11 |  | https://radix-ui.com/primitives |
| @radix-ui/react-menu | 2.1.20 |  | https://radix-ui.com/primitives |
| @radix-ui/react-menubar | 1.1.20 |  | https://radix-ui.com/primitives |
| @radix-ui/react-navigation-menu | 1.2.18 |  | https://radix-ui.com/primitives |
| @radix-ui/react-one-time-password-field | 0.1.12 |  | https://radix-ui.com/primitives |
| @radix-ui/react-password-toggle-field | 0.1.7 |  | https://radix-ui.com/primitives |
| @radix-ui/react-popover | 1.1.19 |  | https://radix-ui.com/primitives |
| @radix-ui/react-popper | 1.3.3 |  | https://radix-ui.com/primitives |
| @radix-ui/react-portal | 1.1.13 |  | https://radix-ui.com/primitives |
| @radix-ui/react-presence | 1.1.7 |  | https://radix-ui.com/primitives |
| @radix-ui/react-primitive | 2.1.7 |  | https://radix-ui.com/primitives |
| @radix-ui/react-progress | 1.1.12 |  | https://radix-ui.com/primitives |
| @radix-ui/react-radio-group | 1.4.3 |  | https://radix-ui.com/primitives |
| @radix-ui/react-roving-focus | 1.1.15 |  | https://radix-ui.com/primitives |
| @radix-ui/react-scroll-area | 1.2.14 |  | https://radix-ui.com/primitives |
| @radix-ui/react-select | 2.3.3 |  | https://radix-ui.com/primitives |
| @radix-ui/react-separator | 1.1.11 |  | https://radix-ui.com/primitives |
| @radix-ui/react-slider | 1.4.3 |  | https://radix-ui.com/primitives |
| @radix-ui/react-slot | 1.3.0 |  | https://radix-ui.com/primitives |
| @radix-ui/react-switch | 1.3.3 |  | https://radix-ui.com/primitives |
| @radix-ui/react-tabs | 1.1.17 |  | https://radix-ui.com/primitives |
| @radix-ui/react-toast | 1.2.19 |  | https://radix-ui.com/primitives |
| @radix-ui/react-toggle | 1.1.14 |  | https://radix-ui.com/primitives |
| @radix-ui/react-toggle-group | 1.1.15 |  | https://radix-ui.com/primitives |
| @radix-ui/react-toolbar | 1.1.15 |  | https://radix-ui.com/primitives |
| @radix-ui/react-tooltip | 1.2.12 |  | https://radix-ui.com/primitives |
| @radix-ui/react-use-callback-ref | 1.1.2 |  | https://radix-ui.com/primitives |
| @radix-ui/react-use-controllable-state | 1.2.3 |  | https://radix-ui.com/primitives |
| @radix-ui/react-use-effect-event | 0.0.3 |  | https://radix-ui.com/primitives |
| @radix-ui/react-use-escape-keydown | 1.1.3 |  | https://radix-ui.com/primitives |
| @radix-ui/react-use-is-hydrated | 0.1.1 |  | https://radix-ui.com/primitives |
| @radix-ui/react-use-layout-effect | 1.1.2 |  | https://radix-ui.com/primitives |
| @radix-ui/react-use-previous | 1.1.2 |  | https://radix-ui.com/primitives |
| @radix-ui/react-use-rect | 1.1.2 |  | https://radix-ui.com/primitives |
| @radix-ui/react-use-size | 1.1.2 |  | https://radix-ui.com/primitives |
| @radix-ui/react-visually-hidden | 1.2.7 |  | https://radix-ui.com/primitives |
| @radix-ui/rect | 1.1.2 |  | https://radix-ui.com/primitives |
| @reduxjs/toolkit | 2.12.0 | Mark Erikson | https://redux-toolkit.js.org |
| @remirror/core-constants | 3.0.0 |  | https://github.com/remirror/remirror/tree/HEAD/packages/remirror__core-constants |
| @standard-schema/spec | 1.1.0 | Colin McDonnell | https://standardschema.dev |
| @standard-schema/utils | 0.3.0 | Fabian Hiller | https://github.com/standard-schema/standard-schema#readme |
| @svar-ui/comments-locales | 2.6.0 |  |  |
| @svar-ui/core-locales | 2.6.0 |  |  |
| @svar-ui/editor-locales | 2.6.0 |  |  |
| @svar-ui/filter-locales | 2.6.0 |  |  |
| @svar-ui/filter-store | 2.6.0 |  |  |
| @svar-ui/gantt-data-provider | 2.7.1 |  |  |
| @svar-ui/gantt-locales | 2.7.1 |  |  |
| @svar-ui/gantt-store | 2.7.1 |  |  |
| @svar-ui/grid-data-provider | 2.7.1 |  |  |
| @svar-ui/grid-locales | 2.7.1 |  |  |
| @svar-ui/grid-store | 2.7.1 |  |  |
| @svar-ui/lib-data-provider | 1.7.1 |  | https://svar.dev/svelte/core/ |
| @svar-ui/lib-data-provider | 1.7.2 |  | https://svar.dev/svelte/core/ |
| @svar-ui/lib-dom | 0.11.1 |  | https://svar.dev/svelte/core/ |
| @svar-ui/lib-dom | 0.12.1 |  | https://svar.dev/svelte/core/ |
| @svar-ui/lib-dom | 0.12.2 |  | https://svar.dev/svelte/core/ |
| @svar-ui/lib-dom | 0.13.1 |  | https://svar.dev/svelte/core/ |
| @svar-ui/lib-react | 1.2.2 |  | https://svar.dev/svelte/core/ |
| @svar-ui/lib-react | 1.3.0 |  | https://svar.dev/svelte/core/ |
| @svar-ui/lib-state | 1.9.6 |  | https://svar.dev/svelte/core/ |
| @svar-ui/lib-state | 1.9.7 |  | https://svar.dev/svelte/core/ |
| @svar-ui/react-comments | 2.6.0 |  | https://svar.dev/react/core/ |
| @svar-ui/react-core | 2.6.0 |  | https://svar.dev/react/core/ |
| @svar-ui/react-editor | 2.6.0 |  | https://svar.dev/react/editor/ |
| @svar-ui/react-filter | 2.6.0 |  | https://svar.dev/react/filter/ |
| @svar-ui/react-gantt | 2.7.1 |  | https://svar.dev/react/gantt/ |
| @svar-ui/react-grid | 2.7.2 |  | https://svar.dev/react/datagrid/ |
| @svar-ui/react-menu | 2.6.0 |  | https://svar.dev/react/core/ |
| @svar-ui/react-tasklist | 2.6.0 |  | https://svar.dev/react/core/ |
| @svar-ui/react-toolbar | 2.6.0 |  | https://svar.dev/react/core/ |
| @svar-ui/tasklist-locales | 2.6.0 |  |  |
| @tiptap/core | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-blockquote | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-bold | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-bubble-menu | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-bullet-list | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-code | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-code-block | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-document | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-dropcursor | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-floating-menu | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-gapcursor | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-hard-break | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-heading | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-history | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-horizontal-rule | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-italic | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-link | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-list-item | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-mention | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-ordered-list | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-paragraph | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-placeholder | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-strike | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-table | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-table-cell | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-table-header | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-table-row | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-task-item | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-task-list | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-text | 2.27.2 |  | https://tiptap.dev |
| @tiptap/extension-text-style | 2.27.2 |  | https://tiptap.dev |
| @tiptap/pm | 2.27.2 |  | https://tiptap.dev |
| @tiptap/react | 2.27.2 |  | https://tiptap.dev |
| @tiptap/starter-kit | 2.27.2 |  | https://tiptap.dev |
| @tiptap/suggestion | 2.27.2 |  | https://tiptap.dev |
| @types/d3-array | 3.2.2 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-array |
| @types/d3-color | 3.1.3 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-color |
| @types/d3-drag | 3.0.7 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-drag |
| @types/d3-ease | 3.0.2 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-ease |
| @types/d3-interpolate | 3.0.4 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-interpolate |
| @types/d3-path | 3.1.1 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-path |
| @types/d3-scale | 4.0.9 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-scale |
| @types/d3-selection | 3.0.11 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-selection |
| @types/d3-shape | 3.2.0 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-shape |
| @types/d3-time | 3.0.4 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-time |
| @types/d3-timer | 3.0.2 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-timer |
| @types/d3-transition | 3.0.9 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-transition |
| @types/d3-zoom | 3.0.8 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-zoom |
| @types/linkify-it | 5.0.0 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/linkify-it |
| @types/markdown-it | 14.2.0 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/markdown-it |
| @types/mdurl | 2.0.0 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/mdurl |
| @types/react | 19.2.17 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/react |
| @types/react-dom | 19.2.3 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/react-dom |
| @types/use-sync-external-store | 0.0.6 |  | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/use-sync-external-store |
| @xyflow/react | 12.11.5 |  | https://reactflow.dev |
| @xyflow/system | 0.0.81 |  | https://github.com/xyflow/xyflow#readme |
| aria-hidden | 1.2.6 | Anton Korzunov | https://github.com/theKashey/aria-hidden#readme |
| classcat | 5.0.5 | Jorge Bucaran | https://github.com/jorgebucaran/classcat#readme |
| clsx | 2.1.1 | Luke Edwards | https://github.com/lukeed/clsx#readme |
| cookie | 1.1.1 | Roman Shtylman | https://github.com/jshttp/cookie#readme |
| crelt | 1.0.7 | Marijn Haverbeke | https://code.haverbeke.berlin/marijn/crelt |
| csstype | 3.2.3 | Fredrik Nicol | https://github.com/frenic/csstype#readme |
| date-fns | 3.6.0 |  | https://github.com/date-fns/date-fns#readme |
| decimal.js-light | 2.5.1 | Michael Mclaughlin | https://github.com/MikeMcl/decimal.js-light#readme |
| detect-node-es | 1.1.0 | Ilya Kantor | https://github.com/thekashey/detect-node |
| es-toolkit | 1.51.0 |  | https://es-toolkit.dev |
| escape-string-regexp | 4.0.0 | Sindre Sorhus | https://github.com/sindresorhus/escape-string-regexp#readme |
| eventemitter3 | 5.0.4 | Arnout Kazemier | https://github.com/primus/eventemitter3#readme |
| fast-deep-equal | 3.1.3 | Evgeny Poberezkin | https://github.com/epoberezkin/fast-deep-equal#readme |
| get-nonce | 1.0.1 | Anton Korzunov | https://github.com/theKashey/get-nonce |
| immer | 11.1.18 | Michel Weststrate | https://github.com/immerjs/immer#readme |
| linkify-it | 5.0.2 |  | https://github.com/markdown-it/linkify-it#readme |
| linkifyjs | 4.3.3 | Nick Frasser | https://linkify.js.org |
| markdown-it | 14.3.1 |  | https://github.com/markdown-it/markdown-it#readme |
| mdurl | 2.1.0 |  | https://github.com/markdown-it/mdurl#readme |
| orderedmap | 2.1.1 | Marijn Haverbeke | https://github.com/marijnh/orderedmap#readme |
| prosemirror-changeset | 2.4.2 |  |  |
| prosemirror-collab | 1.3.1 |  | https://github.com/prosemirror/prosemirror-collab#readme |
| prosemirror-commands | 1.7.2 |  |  |
| prosemirror-dropcursor | 1.8.3 |  |  |
| prosemirror-gapcursor | 1.4.1 |  | https://github.com/prosemirror/prosemirror-gapcursor#readme |
| prosemirror-history | 1.5.0 |  | https://github.com/prosemirror/prosemirror-history#readme |
| prosemirror-inputrules | 1.5.1 |  | https://github.com/prosemirror/prosemirror-inputrules#readme |
| prosemirror-keymap | 1.2.3 |  | https://github.com/prosemirror/prosemirror-keymap#readme |
| prosemirror-markdown | 1.13.6 |  |  |
| prosemirror-menu | 1.3.2 |  |  |
| prosemirror-model | 1.25.11 |  |  |
| prosemirror-schema-basic | 1.2.4 |  | https://github.com/prosemirror/prosemirror-schema-basic#readme |
| prosemirror-schema-list | 1.5.1 |  | https://github.com/prosemirror/prosemirror-schema-list#readme |
| prosemirror-state | 1.4.4 |  | https://github.com/prosemirror/prosemirror-state#readme |
| prosemirror-tables | 1.8.5 |  | https://github.com/ProseMirror/prosemirror-tables#readme |
| prosemirror-trailing-node | 3.0.0 |  | https://github.com/remirror/remirror/tree/HEAD/packages/prosemirror-trailing-node |
| prosemirror-transform | 1.12.0 |  | https://github.com/prosemirror/prosemirror-transform#readme |
| prosemirror-view | 1.42.3 |  |  |
| punycode.js | 2.3.1 | Mathias Bynens | https://mths.be/punycode |
| radix-ui | 1.6.2 |  | https://radix-ui.com/primitives |
| react | 19.2.7 |  | https://react.dev/ |
| react-dom | 19.2.7 |  | https://react.dev/ |
| react-is | 17.0.2 |  | https://reactjs.org/ |
| react-redux | 9.3.0 | Dan Abramov | https://github.com/reduxjs/react-redux |
| react-remove-scroll | 2.7.2 | Anton Korzunov | https://github.com/theKashey/react-remove-scroll#readme |
| react-remove-scroll-bar | 2.3.8 | Anton Korzunov | https://github.com/theKashey/react-remove-scroll-bar#readme |
| react-router | 7.18.1 | Remix Software | https://github.com/remix-run/react-router#readme |
| react-style-singleton | 2.2.3 | Anton Korzunov | https://github.com/theKashey/react-style-singleton#readme |
| recharts | 3.10.1 | recharts group | https://github.com/recharts/recharts |
| redux | 5.0.1 |  | http://redux.js.org |
| redux-thunk | 3.1.0 | Dan Abramov | https://github.com/reduxjs/redux-thunk |
| reselect | 5.2.0 |  | https://github.com/reduxjs/reselect#readme |
| rope-sequence | 1.3.4 | Marijn Haverbeke | https://github.com/marijnh/rope-sequence#readme |
| scheduler | 0.27.0 |  | https://react.dev/ |
| set-cookie-parser | 2.7.2 | Nathan Friedly | https://github.com/nfriedly/set-cookie-parser |
| tiny-invariant | 1.3.3 | Alex Reardon | https://github.com/alexreardon/tiny-invariant#readme |
| tippy.js | 6.3.7 | atomiks | https://atomiks.github.io/tippyjs/ |
| uc.micro | 2.1.0 |  | https://github.com/markdown-it/uc.micro#readme |
| use-callback-ref | 1.3.3 | theKashey | https://github.com/theKashey/use-callback-ref#readme |
| use-sidecar | 1.1.3 | theKashey | https://github.com/theKashey/use-sidecar |
| use-sync-external-store | 1.6.0 |  | https://github.com/facebook/react#readme |
| w3c-keyname | 2.2.8 | Marijn Haverbeke | https://github.com/marijnh/w3c-keyname#readme |
| zustand | 4.5.7 | Paul Henschel | https://github.com/pmndrs/zustand |

## MIT AND ISC

| 패키지 | 버전 | 저자 | 홈페이지 |
|---|---|---|---|
| victory-vendor | 37.3.6 | Formidable | https://commerce.nearform.com/open-source/victory |

## Python-2.0

| 패키지 | 버전 | 저자 | 홈페이지 |
|---|---|---|---|
| argparse | 2.0.1 |  | https://github.com/nodeca/argparse#readme |
