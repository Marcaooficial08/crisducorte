import { expect, Page, test } from "@playwright/test";
import { FIXTURES } from "../tests/setup/fixtures";
import { freeSlot, testDb } from "./db";
import { atSaoPauloTime, futureWednesdayNoon, gotoLoggedIn, loginAs, waitForServerActions } from "./helpers";

// Cliente cancelando pela tela Meus agendamentos (BookingItem). Usa o sábado às 10:30 (cliente) e
// 11:30 (admin): a sexta é das outras specs. As regras "reserva de outro" e "reserva passada" do
// servidor ficam no teste de integração (tests/integration/cancellation.int.test.ts).
const { barbershop, service, clienteA, admin } = FIXTURES;

// Relógio do servidor (SCHEDULE_NOW) numa quarta futura: a home libera a sexta e o sábado dessa semana.
const saturday = (() => {
  const date = futureWednesdayNoon();
  date.setUTCDate(date.getUTCDate() + 3);
  return date;
})();
const saturdayLabel = `Sáb ${saturday.getUTCDate()}`;
const saturdayDd = String(saturday.getUTCDate()).padStart(2, "0");

// Cartão da reserva na /bookings: dia e horário (São Paulo) do cartão.
const bookingCard = (page: Page, dd: string, time: string) =>
  page
    .getByRole("button")
    .filter({ has: page.getByText(dd, { exact: true }) })
    .filter({ has: page.getByText(time, { exact: true }) });

const cancelFromBookings = async (page: Page, userId: string, time: string) => {
  await gotoLoggedIn(page, "/bookings", userId);
  await bookingCard(page, saturdayDd, time).click();
  const sheet = page.getByRole("dialog", { name: "Informações da Reserva" });
  await sheet.getByRole("button", { name: "Cancelar Reserva" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Deseja mesmo cancelar essa reserva?" });
  const cancelled = waitForServerActions(page);
  await confirm.getByRole("button", { name: "Confirmar" }).click();
  await cancelled;

  await expect(page.getByText("Reserva cancelada com sucesso!")).toBeVisible();
  await expect(bookingCard(page, saturdayDd, time)).toHaveCount(0);
};

const cancellationsAt = async (date: Date) => {
  const db = testDb();
  try {
    return {
      bookings: await db.booking.count({ where: { barbershopId: barbershop.id, date } }),
      rows: await db.bookingCancellation.findMany({ where: { date }, select: { byAdmin: true } }),
    };
  } finally {
    await db.$disconnect();
  }
};

test("cliente comum reserva e cancela pela tela Meus agendamentos; o horário volta a ficar livre", async ({ page, context }) => {
  const slot = atSaoPauloTime(saturday, "10:30");
  await freeSlot(slot);
  await loginAs(context, clienteA.sessionToken);

  // Reserva pela home.
  await gotoLoggedIn(page, "/", clienteA.id);
  await page.getByRole("button", { name: new RegExp(`^${saturdayLabel}`) }).click();
  await page.getByRole("button", { name: "10:30", exact: true }).click();
  await page.getByRole("button", { name: `Reservar ${saturdayLabel} às 10:30` }).click();
  const saved = waitForServerActions(page);
  await page.getByRole("dialog", { name: "Confirmar reserva" }).getByRole("button", { name: "Confirmar reserva" }).click();
  await saved;
  await expect(page.getByText(`Reservado! ${saturdayLabel} às 10:30.`).first()).toBeVisible();

  await cancelFromBookings(page, clienteA.id, "10:30");

  const { bookings, rows } = await cancellationsAt(slot);
  expect(bookings).toBe(0);
  expect(rows).toContainEqual({ byAdmin: false });

  // Home: o horário está livre de novo.
  await gotoLoggedIn(page, "/", clienteA.id);
  await page.getByRole("button", { name: new RegExp(`^${saturdayLabel}`) }).click();
  await expect(page.getByRole("button", { name: "10:30", exact: true })).toBeEnabled();
});

// Mesmo componente logado como admin (o /adm usa outro): a própria reserva não conta como byAdmin.
test("admin cancela a própria reserva pela tela Meus agendamentos", async ({ page, context }) => {
  const slot = atSaoPauloTime(saturday, "11:30");
  await freeSlot(slot);
  const db = testDb();
  try {
    await db.booking.create({ data: { userId: admin.id, serviceId: service.id, barbershopId: barbershop.id, date: slot } });
  } finally {
    await db.$disconnect();
  }

  try {
    await loginAs(context, admin.sessionToken);
    await cancelFromBookings(page, admin.id, "11:30");

    const { bookings, rows } = await cancellationsAt(slot);
    expect(bookings).toBe(0);
    expect(rows).toContainEqual({ byAdmin: false });
  } finally {
    // O estados.spec conta com o admin sem reservas.
    await freeSlot(slot);
  }
});

test("reserva passada aparece como Finalizado e o botão de cancelar fica desabilitado", async ({ page, context }) => {
  // Há 5 dias, 18:30 em São Paulo.
  const past = atSaoPauloTime(new Date(Date.now() - 5 * 24 * 60 * 60 * 1000), "18:30");
  const pastDd = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", timeZone: "America/Sao_Paulo" }).format(past);
  await freeSlot(past);
  const db = testDb();
  try {
    await db.booking.create({ data: { userId: clienteA.id, serviceId: service.id, barbershopId: barbershop.id, date: past } });
  } finally {
    await db.$disconnect();
  }

  try {
    await loginAs(context, clienteA.sessionToken);
    await gotoLoggedIn(page, "/bookings", clienteA.id);
    const card = bookingCard(page, pastDd, "18:30");
    await expect(card).toContainText("Finalizado");
    await card.click();
    const sheet = page.getByRole("dialog", { name: "Informações da Reserva" });
    await expect(sheet.getByRole("button", { name: "Cancelar Reserva" })).toBeDisabled();
  } finally {
    await freeSlot(past);
  }
});
