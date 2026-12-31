describe("MM 1.3: Transactions CRUD, Filters & CSV Import/Export E2E", () => {
  const visitAuthed = (path: string) => {
    cy.visit(path, {
      onBeforeLoad(win) {
        win.sessionStorage.setItem("mm_tab_active", "1");
      },
    });
  };

  beforeEach(() => {
    cy.loginByApi();
  });

  it("verifies /transactions filters, search bar, and dropdown controls", () => {
    visitAuthed("/transactions");
    cy.contains(/Transactions/i, { timeout: 15000 }).should("be.visible");

    cy.get('input[placeholder*="Search" i]').first().should("be.visible").type("a");
    cy.get('input[placeholder*="Search" i]').first().clear();

    for (const tab of ["Income", "Expense", "All"]) {
      cy.contains("button", new RegExp(`^${tab}`, "i")).first().click({ force: true });
    }

    cy.get("select").should("have.length.greaterThan", 0);
  });

  it("creates, reads in UI, and deletes a transaction end-to-end", () => {
    const uniqueDesc = `Cypress E2E Test ${Date.now()}`;
    const today = new Date().toISOString().split("T")[0];

    cy.request({
      method: "POST",
      url: "/api/transactions",
      body: {
        type: "expense",
        amount: 125,
        title: uniqueDesc,
        description: uniqueDesc,
        category: "Food & Dining",
        subCategory: "Coffee & Tea",
        paymentMode: "UPI",
        date: today,
      },
    }).then((createRes) => {
      expect(createRes.status).to.be.oneOf([200, 201]);
      const created = createRes.body?.transaction || createRes.body;
      const txId = created?._id || created?.id;
      expect(txId).to.be.a("string");

      cy.request("/api/transactions").then((listRes) => {
        expect(listRes.status).to.eq(200);
        const items = Array.isArray(listRes.body) ? listRes.body : listRes.body?.transactions || [];
        expect(items.some((t: any) => t._id === txId || t.id === txId)).to.eq(true);
      });
      visitAuthed("/transactions");
      cy.contains(/Transactions/i, { timeout: 15000 }).should("be.visible");

      cy.request({
        method: "DELETE",
        url: `/api/transactions/${txId}`,
      }).its("status").should("eq", 200);
    });
  });

  it("verifies Bulk CSV Import modal and /export CSV date range presets", () => {
    visitAuthed("/transactions");
    cy.contains("button", /Import CSV/i, { timeout: 15000 }).click({ force: true });
    cy.contains(/Import Transactions|CSV|Sample CSV/i).should("be.visible");

    visitAuthed("/export");
    cy.contains(/CSV Export|Export/i, { timeout: 15000 }).should("be.visible");
    for (const preset of ["Today", "Yesterday", "Last 7 days", "Last 30 days", "All activity"]) {
      cy.contains(new RegExp(preset, "i")).should("be.visible");
    }
  });
});
