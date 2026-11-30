// Credenziali degli account di test (admin/operatore), seminati
// nell'emulatore Firebase da scripts/seed-emulator.js prima di ogni run
// (tests/global-setup.js). Fisse e note perché l'emulatore è locale ed
// effimero: non sono segreti da proteggere come lo sarebbero su un progetto
// reale.
export const TEST_ADMIN = { email: "admin@test.local", password: "Test1234!" };
export const TEST_OPERATOR = { email: "operatore@test.local", password: "Test1234!" };
// Account tecnico per la pulizia tra un test e l'altro: admin in modalità
// demo (le regole lasciano cancellare voci di registro solo così).
export const TEST_CLEANUP = { email: "pulizia@test.local", password: "Test1234!" };
// Account della cassa del menù: ruolo "cassa", sola lettura dei registri.
export const TEST_CASSA = { email: "cassa@test.local", password: "Test1234!" };
// Autenticato ma senza haccpStaff/{uid} — stato "no-role" (staff-shared.jsx).
export const TEST_NO_ROLE = { email: "norole@test.local", password: "Test1234!" };

export const ZONE_CUCINA = "Cucina";
export const EQUIPMENT_FRIGO_CARNI = "Frigo carni";
export const CLEANING_TASK_BANCO = "Sanificazione banco lavoro";

// Anagrafica di tracciabilità seminata da scripts/seed-emulator.js.
export const SUPPLIER_CASEIFICIO = "Caseificio Aspromonte";
export const LOT_MOZZARELLA = { code: "MZ-2411", product: "Mozzarella fior di latte" }; // scade tra 2 giorni
export const LOT_MACINATO = { code: "CM-7781", product: "Carne macinata" };
export const RECIPE_RAGU = "Ragù di carne";

// Account con nome utente come quelli del menù (cuoco@staff.masseria.local):
// si accede scrivendo solo "cuoco".
export const TEST_USERNAME = { username: "cuoco", email: "cuoco@staff.masseria.local", password: "Test1234!" };
