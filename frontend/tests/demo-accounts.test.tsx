import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LoginScreen } from "@/components/auth/LoginScreen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/api", () => ({ api: { auth: { login: vi.fn(), register: vi.fn(), availability: vi.fn() } } }));

describe("LoginScreen demo accounts", () => {
  it("fills the form with the chosen role and the demo password", async () => {
    render(<LoginScreen demoPassword="Demo-pass-1" />);
    expect(screen.getAllByRole("heading", { name: "Try a demo account" }).length).toBeGreaterThan(0);
    await userEvent.click(screen.getAllByRole("button", { name: "Use Manager account" })[0]);
    expect((screen.getByLabelText("Username or email") as HTMLInputElement).value).toBe("manager@example.com");
    expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("Demo-pass-1");
    await userEvent.click(screen.getAllByRole("button", { name: "Use Admin account" })[0]);
    expect((screen.getByLabelText("Username or email") as HTMLInputElement).value).toBe("admin@example.com");
  });

  it("hides the card when no demo password is configured", () => {
    render(<LoginScreen />);
    expect(screen.queryAllByText("Try a demo account")).toHaveLength(0);
  });
});
