import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import type { UserAccount } from "@/lib/api/schemas";
import { AllUsersList } from "./AllUsersList";

const SOFIA: UserAccount = {
  id: "s1", firstName: "Sofia", lastName: "Super", normalizedName: "sofia super", email: "sofia@uefs.br",
  isShadowBanned: false, role: "Superadmin", emailVerified: true,
  createdAt: "2026-01-10T12:00:00.000Z", lastSeenAt: "2026-11-30T17:20:00.000Z",
};
const ANA: UserAccount = {
  id: "u1", firstName: "Ana", lastName: "Admin", normalizedName: "ana admin", email: "ana@uefs.br",
  isShadowBanned: false, role: "Admin", organizationId: "org-1", emailVerified: true,
  createdAt: "2026-02-03T12:00:00.000Z", lastSeenAt: "2026-12-01T13:05:00.000Z",
};
const CARLA: UserAccount = {
  id: "u2", firstName: "Carla", lastName: "Pendente", normalizedName: "carla pendente", email: "carla@ufba.br",
  isShadowBanned: false, role: "Member", organizationId: "org-2", emailVerified: false,
  createdAt: "2026-11-28T12:00:00.000Z", lastSeenAt: null,
};
const DIEGO: UserAccount = {
  id: "u3", firstName: "Diego", lastName: "Órfão", normalizedName: "diego orfao", email: "diego@exemplo.org",
  isShadowBanned: false, role: "Moderator", organizationId: "org-gone", emailVerified: true,
  createdAt: "2026-05-01T12:00:00.000Z", lastSeenAt: "2026-06-15T09:00:00.000Z",
};

const NAMES = new Map([["org-1", "Universidade Estadual de Feira de Santana"], ["org-2", "Universidade Federal da Bahia"]]);

const meta = {
  title: "Dashboard/Global/AllUsersList",
  component: AllUsersList,
  parameters: { layout: "padded" },
  args: { users: [SOFIA, ANA, CARLA], organizationNames: NAMES },
} satisfies Meta<typeof AllUsersList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Superadmins sit in the global context; each row says whether the e-mail was confirmed and when the person last came in (Brazil time). */
export const Default: Story = {
  play: async ({ canvas }) => {
    const sofia = canvas.getByRole("row", { name: /Sofia Super/ });
    await expect(sofia).toHaveTextContent("Sistema Global");
    await expect(sofia).toHaveTextContent("Superadmin");
    await expect(sofia).toHaveTextContent("30/11/2026, 14:20");

    const ana = canvas.getByRole("row", { name: /Ana Admin/ });
    await expect(ana).toHaveTextContent("Universidade Estadual de Feira de Santana");
    await expect(ana).toHaveTextContent("Administrador");
    await expect(ana).toHaveTextContent("Confirmado");
  },
};

/** The organization names could not be loaded. */
export const NamesUnavailable: Story = {
  args: { users: [ANA], organizationNames: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("row", { name: /Ana Admin/ })).toHaveTextContent("Nome não carregado");
  },
};

/** Someone who never confirmed the e-mail and never accessed the system. */
export const PendingAccount: Story = {
  args: { users: [CARLA] },
  play: async ({ canvas }) => {
    const row = canvas.getByRole("row", { name: /Carla Pendente/ });
    await expect(row).toHaveTextContent("Não confirmado");
    await expect(row).toHaveTextContent("Nunca acessou");
  },
};

/** An organization whose name isn't known is shown by its identifier, never hidden. */
export const UnknownOrganization: Story = {
  args: { users: [DIEGO] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("row", { name: /Diego Órfão/ })).toHaveTextContent("Organização org-gone");
  },
};
