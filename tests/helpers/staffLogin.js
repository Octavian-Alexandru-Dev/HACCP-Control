// Blocco di login ripetuto in ogni spec: tutte le aree passano dallo stesso
// form (nome utente o email / password / "Accedi") di StaffLoginScreen (staff-shared.jsx).
export async function staffLogin(page, { email, password }) {
  await page.getByLabel("Nome utente o email").fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: /accedi/i }).click();
}
