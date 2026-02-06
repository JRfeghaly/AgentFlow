import { Workflow } from "./types.js";

export const workflows: Record<string, Workflow> = {
  "onboarding-demo": {
    id: "onboarding-demo",
    name: "Onboarding Demo",
    nodes: [
      { id: "s1", type: "say", text: "Welcome! I can check weather or open tickets." },
      {
        id: "t1",
        type: "tool",
        tool: "weather.lookup",
        input: { location: "Paris" }
      },
      { id: "s2", type: "say", text: "Done! Let me know what you need." }
    ]
  }
};
