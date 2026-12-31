describe("MM 1.2: Dashboard KPIs, Category Budgets & Financial Analytics E2E", () => {
  beforeEach(() => {
    cy.loginByApi();
    cy.visit("/");
    cy.window().then((win) => win.sessionStorage.setItem("mm_tab_active", "1"));
  });

  it("renders Dashboard KPI cards, 6-month cashflow trends, and Payment Mix Donut", () => {
    cy.visit("/");
    cy.contains(/Total Balance/i, { timeout: 15000 }).should("be.visible");
    cy.contains(/Total Income/i).should("be.visible");
    cy.contains(/Total Expense/i).should("be.visible");
    cy.contains(/Income & Expense Trends|Payment Mix/i).should("be.visible");
    cy.get("svg").should("have.length.greaterThan", 2);
  });

  it("verifies Monthly Category Budgets status badge and budget cap API", () => {
    cy.visit("/");
    cy.contains(/Monthly Category Budgets|Budgets/i, { timeout: 15000 }).should("be.visible");
    cy.contains(/WITHIN LIMITS|EXCEEDED|Set Cap|Budget/i).should("be.visible");

    cy.request("/api/budgets").then((res) => {
      expect(res.status).to.eq(200);
    });
  });

  it("tests /analytics period filters and Income/Expense breakdown charts", () => {
    cy.visit("/analytics");
    cy.contains(/Financial Analytics|Analytics/i, { timeout: 15000 }).should("be.visible");

    for (const label of ["Today", "Yesterday", "Last Week", "Last Month", "All Time"]) {
      cy.contains("button", new RegExp(label, "i")).click({ force: true });
    }

    cy.contains(/Income Sources|Expense Categories|Payment Mode/i).should("be.visible");
    cy.get("svg").should("have.length.greaterThan", 0);
  });
});
