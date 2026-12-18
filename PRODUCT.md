# Lottie Studio — Product Direction (v1)

## Positioning

**Branded UI micro-motions for coding agents.**

The product is a capability inside the agent the user already works with — not a standalone AI
animation website. The host agent reasons and talks to the user; Lottie Studio owns the motion engine,
the template library, the visual feedback loop and the last mile into the project.

## Target user and job

- **Primary user:** developers, indie developers and product teams who already use a coding agent
  (Claude, ChatGPT, VS Code, DSH, …) and need UI micro-interactions: loading, success, empty state,
  onboarding, error, list/card entrance.
- **Job:** "Give my product a brand-consistent, lightweight, production-ready motion in the place
  I'm already building, without opening a motion-design tool or hand-editing Lottie JSON."
- **Why this form fits:** the agent already has project context (design tokens, components, code,
  requirements). The preview gives the model and the user shared "eyes", and export lands the asset
  in the project. UI motion is an occasional need; being available at the moment inside a daily-use
  agent matters more than winning a daily-active website.

## The loop we optimize

Describe → `create_motion` → preview in the host → tune via chat or the preview → `export_motion` →
agent wires the component into the project.

The success event is **a motion that gets exported and integrated**, not a generated message or a
large chat.

## Product decisions in v1

- **Template + parameters over free-form Lottie generation.** The model chooses a template, brand
  colors and a few semantic options; the server compiles a deterministic, validated Lottie asset.
  This makes the first result usable and editable instead of a lottery of raw JSON.
- **Full Lottie JSON never enters model context.** The model sees `motionId`, compact summaries and
  quality notes; the preview fetches the full document through an app-only tool. Documents live on
  the server.
- **The preview is interactive, not a poster.** Users can tune brand colors, duration, canvas,
  easing, loop and template options, apply the change, and the model is informed through
  `ui/update-model-context`. "Ask agent to integrate" hands work back via `ui/message`.
- **Export is the product's end state.** A typed React component + Lottie JSON written to the
  user's workspace, with reduced-motion handling and accessible labeling.
- **No built-in agent, no LLM keys, no chat UI, no prompt stack.** Host agent capabilities improve for
  free; the product focuses on templates, quality and the last mile.
- **No community/explore/accounts in v1.** A marketplace is a separate two-sided product, not a
  natural fit for an inline MCP App. It would need a separate web surface if ever pursued.

## Explicit non-goals

- Professional motion design (keyframe timelines, bezier curve editing, After Effects replacement).
- Social/content-creator video assets (GIF/MP4/TGS as the primary output).
- Asset marketplace, community feed, remix graph, comments/follows.
- Team collaboration and accounts in v1.

## How we will judge it

- Rate of `create_motion` calls that reach `export_motion`.
- Number of tune/iterate rounds before export, and whether the preview's manual controls are used
  (signal that the visual loop matters).
- Whether exported motions get integrated / reused (same template, new brand colors).
- Drop-off from preview to export — if users only look and never land a motion in a project, the
  product is a demo, not a tool.

## Open product questions

- **Who owns the host?** If the host is our own product, the MCP App is the default container for
  this capability and distribution/lifecycle are ours. If it is a third-party host, the preview's
  UX, lifecycle, brand recall and monetization are constrained; it is more of an acquisition /
  capability channel early on.
- **Monetization:** free local MCP server vs hosted render/export or team template packs later.
- **Expansion:** design-token import from the project, sequences/storyboards, more templates, and
  hosted GIF/APNG/video export — only if they strengthen the "UI micro-motion into the project" job.
