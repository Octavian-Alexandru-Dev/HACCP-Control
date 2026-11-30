// Guscio dell'app su telefono (PhoneShell in app/Navigation.jsx): lo stesso
// schema dell'area staff del menù (PhoneApp.jsx di masseria-menu-firebase),
// così chi passa da un'app all'altra si ritrova: barra in alto con titolo,
// chi è collegato e azioni con icona + etichetta; sezioni in una barra in
// basso. TopBar (shared.jsx) legge da qui se è dentro il guscio.
import { createContext, useContext } from "react";

export const ShellContext = createContext(null);
export const useShell = () => useContext(ShellContext);

// Area staff del menù (stesso progetto Firebase, stessi account): il
// pulsante "Sala" ci torna nella stessa scheda. Il menù fa il contrario con
// il pulsante "HACCP" (haccpLink.js nel repo del menù).
export const MENU_STAFF_URL = "https://menu.masseria-della-piana.it/?area=staff";

export const ROLE_LABELS = { admin: "Amministratore", operatore: "Operatore", cassa: "Cassa (sola lettura)" };

export const TOP_BAR_HEIGHT = 64;
export const BOTTOM_NAV_HEIGHT = 72;
