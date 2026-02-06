export type WorkflowNode =
  | {
      id: string;
      type: "say";
      text: string;
    }
  | {
      id: string;
      type: "tool";
      tool: string;
      input: Record<string, unknown>;
    };

export type Workflow = {
  id: string;
  name: string;
  nodes: WorkflowNode[];
};
