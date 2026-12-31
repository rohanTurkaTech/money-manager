declare global {
  namespace Cypress {
    interface Chainable {
      loginByApi(email?: string, password?: string): Chainable<void>;
    }
  }
}

Cypress.Commands.add("loginByApi", (email?: string, password?: string) => {
  cy.env(["TEST_EMAIL", "TEST_PASSWORD"]).then((envVars) => {
    const userEmail = email || envVars.TEST_EMAIL || "rohan@turka.tech";
    const userPass = password || envVars.TEST_PASSWORD || "rohan@123";

    cy.session([userEmail], () => {
      cy.request({
        method: "POST",
        url: "/api/auth/login",
        body: { email: userEmail, password: userPass },
      }).then((res) => {
        expect(res.status).to.eq(200);
      });
      cy.visit("/");
      cy.window().then((win) => {
        win.sessionStorage.setItem("mm_tab_active", "1");
      });
    });
  });
});

export {};
