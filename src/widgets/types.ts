export type TonightWidgetProps = {
  level: 'go' | 'maybe' | 'skip' | 'none';
  /** the answer: "Go out at 9:40 PM" */
  title: string;
  /** one line of conditions: "Clear · truly dark 6:12 PM" */
  line: string;
  /** the next thing to look at, or empty */
  next: string;
  /** when this was worked out: "Updated 5:20 PM" */
  updated: string;
};
