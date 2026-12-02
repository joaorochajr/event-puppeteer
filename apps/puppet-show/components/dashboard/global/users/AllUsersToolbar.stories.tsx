import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent } from "storybook/test";
import { AllUsersToolbar } from "./AllUsersToolbar";

const meta = {
  title: "Dashboard/Global/AllUsersToolbar",
  component: AllUsersToolbar,
  parameters: { layout: "padded" },
  args: { search: "", role: null, onSearchChange: fn(), onRoleChange: fn() },
} satisfies Meta<typeof AllUsersToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Typing reports the search; picking a type keeps one role, and "Todos os tipos" clears it. */
export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.type(canvas.getByLabelText("Buscar por nome ou e-mail"), "a");
    await expect(args.onSearchChange).toHaveBeenCalledWith("a");

    const role = canvas.getByLabelText("Tipo de usuário");
    await expect(role).toHaveValue("");
    await userEvent.selectOptions(role, "Superadmin");
    await expect(args.onRoleChange).toHaveBeenLastCalledWith("Superadmin");
  },
};

/** With a role kept, the select shows it and can go back to every role. */
export const FilteredByRole: Story = {
  args: { search: "maria", role: "Moderator" },
  play: async ({ canvas, args }) => {
    const role = canvas.getByLabelText("Tipo de usuário");
    await expect(role).toHaveValue("Moderator");
    await expect(canvas.getByLabelText("Buscar por nome ou e-mail")).toHaveValue("maria");
    await userEvent.selectOptions(role, "Todos os tipos");
    await expect(args.onRoleChange).toHaveBeenLastCalledWith(null);
  },
};
