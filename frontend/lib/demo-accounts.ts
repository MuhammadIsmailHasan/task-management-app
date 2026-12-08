export interface DemoAccount {
  role: string;
  email: string;
  summary: string;
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { role: "Admin", email: "admin@example.com", summary: "Manages users and every board" },
  { role: "Manager", email: "manager@example.com", summary: "Creates and runs boards" },
  { role: "Supervisor", email: "supervisor@example.com", summary: "Oversees work across boards" },
  { role: "Member", email: "member@example.com", summary: "Works on assigned cards" },
];
