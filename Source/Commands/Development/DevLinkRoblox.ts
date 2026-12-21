// Dependencies:
// -------------

import {
  SlashCommandBuilder,
  InteractionContextType,
  ApplicationIntegrationType,
} from "discord.js";

import { ExecuteManualRobloxLink } from "#Cmds/Utility/AdminLinkRoblox.js";
import { Autocomplete } from "#Cmds/Miscellaneous/Login.js";

// ---------------------------------------------------------------------------------------
// Command Handling:
// -----------------
async function Callback(CmdInteract: SlashCommandInteraction<"cached">) {
  const InputUserId = CmdInteract.options.getUser("user", true).id;
  const InputUsername = CmdInteract.options.getString("username", true);
  const InputGuildId = CmdInteract.options.getString("guild") ?? CmdInteract.guildId;

  return ExecuteManualRobloxLink(CmdInteract, InputUserId, InputGuildId, InputUsername);
}

// ---------------------------------------------------------------------------------------
// Command Structure:
// ------------------
const CommandObject: SlashCommandObject<any> = {
  options: { cooldown: 5, dev_only: true },
  callback: Callback,
  autocomplete: Autocomplete,

  data: new SlashCommandBuilder()
    .setName("dev-link-roblox")
    .setDescription(
      "Manually link a Roblox account to a specific user in any Guild, skipping verification."
    )
    .setContexts(InteractionContextType.Guild)
    .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
    .addUserOption((Opt) =>
      Opt.setName("user")
        .setDescription("The target user to link their Roblox account.")
        .setRequired(true)
    )
    .addStringOption((Option) =>
      Option.setName("username")
        .setDescription("The Roblox username of the target.")
        .setMinLength(3)
        .setMaxLength(20)
        .setRequired(true)
        .setAutocomplete(true)
    )
    .addStringOption((Opt) =>
      Opt.setName("guild")
        .setDescription(
          "The target guild ID to link the person's account to (defaults to current)."
        )
        .setMinLength(15)
        .setMaxLength(22)
        .setRequired(false)
    ),
};

// ---------------------------------------------------------------------------------------
export default CommandObject;
