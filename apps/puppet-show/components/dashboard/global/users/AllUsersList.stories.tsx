import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent } from "storybook/test";
import type { UserAccount } from "@/lib/api/schemas";
import { AllUsersList } from "./AllUsersList";

const USERS: UserAccount[] = [
  { id: "u1", firstName: "Rita", lastName: "Root", email: "root@example.org", role: "Superadmin", isShadowBanned: false, emailVerified: true, createdAt: "2026-09-01T12:00:00Z", inOrganization: false },
  { id: "u2", firstName: "Ana", lastName: "Lima", email: "ana@example.org", role: "Admin", isShadowBanned: false, emailVerified: true, createdAt: "2026-09-02T12:00:00Z", inOrganization: true, organizationId: "o1", organizationName: "UEFS" },
  { id: "u3", firstName: "Caio", lastName: "Souza", email: "caio@example.org", role: "Member", isShadowBanned: true, emailVerified: false, createdAt: "2026-09-03T12:00:00Z", inOrganization: false, organizationId: "o1", organizationName: "UEFS", removedAt: "2026-10-01T12:00:00Z" },
];

const meta = {
  title: "Components/Dashboard/Global/AllUsersList",
  component: AllUsersList,
  parameters: { layout: "padded" },
  decorators: [(Story) => <div className="dash-main"><Story /></div>],
  args: { state: { status: "ready", users: USERS }, onRetry: fn() },
  tags: ["autodocs"],
} satisfies Meta<typeof AllUsersList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every account; "Sem organização" keeps the Superadmin and the removed account; the search narrows it. */
export const Everyone: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("3 usuários")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Sem organização" }));
    await expect(canvas.getByText("2 usuários")).toBeInTheDocument();
    await expect(canvas.getByText("Nenhuma (era de UEFS)")).toBeInTheDocument();
    await userEvent.type(canvas.getByRole("searchbox", { name: "Buscar por nome ou email" }), "caio");
    await expect(canvas.getByText("1 usuário")).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { state: { status: "loading" } } };
