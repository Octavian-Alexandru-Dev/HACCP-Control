// Accesso unificato con il menù (stesso progetto Firebase, stessi account):
// il personale entra con un nome utente ("marco"), che sta per un indirizzo
// interno senza posta ("marco@staff.masseria.local"). Chi scrive una "@"
// usa l'email così com'è. È la stessa regola del menù
// (masseria-menu-firebase/src/staffUsername.js): se cambia lì, cambia qui.
export const USERNAME_DOMAIN = "staff.masseria.local";

export function loginEmail(value) {
  const v = String(value || "").trim().toLowerCase();
  if (!v || v.includes("@")) return v;
  return `${v}@${USERNAME_DOMAIN}`;
}
