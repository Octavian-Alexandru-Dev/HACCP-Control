// Mappa nome → icona lucide per i registri dichiarati in registers.js
// (che resta puro dato, senza import React).
import {
  Flame, Snowflake, Droplets, Beaker, PackageCheck, Wrench, Bug, OctagonAlert, GraduationCap, Recycle, ClipboardList,
} from "lucide-react";

const ICONS = { Flame, Snowflake, Droplets, Beaker, PackageCheck, Wrench, Bug, OctagonAlert, GraduationCap, Recycle };

export function registerIcon(name) {
  return ICONS[name] || ClipboardList;
}
