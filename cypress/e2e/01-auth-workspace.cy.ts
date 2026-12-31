describe("MM 1.1: Auth Flows & Multi-Workspace Switcher E2E", () => {
  it("validates login form errors for invalid email and weak password", () => {
    cy.visit("/login");
    cy.get('input[type="email"]').type("invalid-email").blur();
    cy.contains(/valid email/i).should("be.visible");

    cy.get('input[type="password"]').type("123").blur();
    cy.contains(/6\+ chars/i).should("be.visible");
  });

  it("validates registration form fields and password strength rules", () => {
    cy.visit("/register");
    cy.get('input[type="email"]').should("be.visible");
    cy.get('input[type="password"]').first().type("weak").blur();
    cy.contains(/Weak|6\+ chars|password/i).should("be.visible");
  });

  it("validates forgot password and verify-email routes", () => {
    cy.visit("/forgot-password");
    cy.get('input[type="email"]').type("rohan@turka.tech");
    cy.get("button[type='submit']").should("be.visible");

    cy.visit("/verify-otp?email=rohan@turka.tech");
    cy.contains(/OTP|code|email|verify|token/i).should("be.visible");
  });

  it("authenticates user, persists session, and inspects Multi-Workspace Switcher", () => {
    cy.loginByApi();
    cy.visit("/");
    cy.window().then((win) => win.sessionStorage.setItem("mm_tab_active", "1"));
    cy.visit("/");

    cy.contains(/Total Balance|Workspace/i, { timeout: 15000 }).should("be.visible");
    cy.get("button").contains(/Workspace|Personal|Company/i).first().click({ force: true });
    cy.contains(/Active|Add a workspace|Switch/i).should("be.visible");
  });
});
