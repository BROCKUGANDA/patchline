import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nProvider, translate, useI18n } from "./i18n";

function Probe() {
  const { t, locale, setLocale } = useI18n();
  return (
    <div>
      <span data-testid="sign-in">{t("auth.signIn")}</span>
      <span data-testid="locale">{locale}</span>
      <button type="button" onClick={() => setLocale("es")}>
        ES
      </button>
    </div>
  );
}

describe("i18n", () => {
  it("translates known keys per locale with English fallback", () => {
    expect(translate("en", "auth.signIn")).toBe("Sign in");
    expect(translate("es", "auth.signIn")).toBe("Iniciar sesión");
    expect(translate("es", "nav.incidents")).toBe("Incidentes");
  });

  it("provider renders translations and switches locale", () => {
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("sign-in")).toHaveTextContent("Sign in");
    expect(screen.getByTestId("locale")).toHaveTextContent("en");
    fireEvent.click(screen.getByRole("button", { name: "ES" }));
    expect(screen.getByTestId("sign-in")).toHaveTextContent("Iniciar sesión");
    expect(screen.getByTestId("locale")).toHaveTextContent("es");
  });
});
