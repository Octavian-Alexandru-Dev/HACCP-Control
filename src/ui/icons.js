// Mappa nome → icona lucide per i registri dichiarati in registers.js
// (che resta puro dato, senza import React).
import {
  Flame, Snowflake, Droplets, Beaker, PackageCheck, Wrench, Bug, OctagonAlert, GraduationCap, Recycle, ClipboardList, ListChecks,
} from "lucide-react";

const ICONS = { Flame, Snowflake, Droplets, Beaker, PackageCheck, Wrench, Bug, OctagonAlert, GraduationCap, Recycle, ListChecks };

export function registerIcon(name) {
  return ICONS[name] || ClipboardList;
}
