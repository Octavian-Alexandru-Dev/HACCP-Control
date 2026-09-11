// Credenziali degli account di test (admin/operatore), seminati
// nell'emulatore Firebase da scripts/seed-emulator.js prima di ogni run
// (tests/global-setup.js). Fisse e note perché l'emulatore è locale ed
// effimero: non sono segreti da proteggere come lo sarebbero su un progetto
// reale.
export const TEST_ADMIN = { email: "admin@test.local", password: "Test1234!" };
export const TEST_OPERATOR = { email: "operatore@test.local", password: "Test1234!" };
// Autenticato ma senza staff/{uid} — stato "no-role" (staff-shared.jsx).
export const TEST_NO_ROLE = { email: "norole@test.local", password: "Test1234!" };

export const ZONE_CUCINA = "Cucina";
export const EQUIPMENT_FRIGO_CARNI = "Frigo carni";
export const CLEANING_TASK_BANCO = "Sanificazione banco lavoro";
