import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Login } from "./login";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("../lib/session", () => ({
  useSession: () => ({ me: null, loading: false }),
}));

vi.mock("../lib/api", () => ({
  api: vi.fn(async () => ({ ok: true })),
}));

describe("Login", () => {
  it("renders the sign-in form with demo quick-fill", () => {
    render(<Login />);
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.getByText("admin@patchline.demo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Forgot password?" })).toBeInTheDocument();
  });

  it("quick-fill populates demo credentials", () => {
    render(<Login />);
    fireEvent.click(screen.getByText("admin@patchline.demo"));
    expect(screen.getByLabelText("Email")).toHaveValue("admin@patchline.demo");
    expect(screen.getByLabelText("Password")).toHaveValue("patchline-demo");
  });

  it("switches to the password-reset request form", () => {
    render(<Login />);
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    expect(screen.getByRole("heading", { name: "Reset password" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request reset token" })).toBeInTheDocument();
  });
});
