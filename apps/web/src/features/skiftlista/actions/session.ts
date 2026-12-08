"use server"

import { redirect } from "next/navigation"

import { callShifts, personalLoginUrl } from "../server/personal"

/**
 * Logg ut in the top bar: Personal ends the session, as its own Logg ut
 * does, and the leader lands on Personal's login page.
 */
export async function logOut(): Promise<void> {
  await callShifts("/logout", null, { method: "POST" })
  redirect(personalLoginUrl())
}
