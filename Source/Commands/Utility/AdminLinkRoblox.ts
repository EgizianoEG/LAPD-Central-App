// Dependencies:
// -------------

import {
  ButtonStyle,
  MessageFlags,
  ComponentType,
  ButtonBuilder,
  ActionRowBuilder,
  SlashCommandBuilder,
  PermissionFlagsBits,
  InteractionContextType,
  ApplicationIntegrationType,
} from "discord.js";

import {
  WarnContainer,
  InfoContainer,
  ErrorContainer,
  SuccessContainer,
} from "#Utilities/Classes/ExtraContainers.js";

import { FormatUsername } from "#Utilities/Strings/Formatters.js";
import { Autocomplete, HandleInvalidUsername } from "#Cmds/Miscellaneous/Login.js";

import HandleActionCollectorExceptions from "#Utilities/Discord/HandleCompCollectorExceptions.js";
import DisableMessageComponents from "#Utilities/Discord/DisableMsgComps.js";
import SetLinkedRobloxAccount from "#Utilities/Database/LinkRobloxAccount.js";
import GetIdByUsername from "#Utilities/Roblox/GetIdByUsername.js";
import IsUserLoggedIn from "#Utilities/Database/IsUserLoggedIn.js";
import GetUserInfo from "#Utilities/Roblox/GetUserInfo.js";

// ---------------------------------------------------------------------------------------
// Constants:
// ----------
const OverwritePromptTimeoutMs = 5 * 60_000;
const EphemeralV2Flags = MessageFlags.Ephemeral | MessageFlags.IsComponentsV2;

// ---------------------------------------------------------------------------------------
// Helper Functions:
// -----------------
/**
 * Prompts the command invoker with a private confirmation message before overwriting an existing
 * Roblox link.
 * @param CmdInteract - The slash command interaction.
 * @param TargetUserId - The Discord user Id being linked.
 * @param TargetGuildId - The Discord guild Id where the linkage applies.
 * @param ExistingRobloxId - The currently linked Roblox user Id.
 * @param NewRobloxId - The new Roblox user Id to link.
 * @param FormattedNewAccount - The formatted display string for the new Roblox account.
 * @returns The resulting interaction reply or `null` if timed out.
 */
async function HandleOverwriteConfirmation(
  CmdInteract: SlashCommandInteraction<"cached">,
  TargetUserId: string,
  TargetGuildId: string,
  ExistingRobloxId: number,
  NewRobloxId: number,
  FormattedNewAccount: string
) {
  const ExistingAccountInfo = await GetUserInfo(ExistingRobloxId).catch(() => null);
  const FormattedExistingAccount = ExistingAccountInfo
    ? FormatUsername(ExistingAccountInfo, false, true)
    : `\`${ExistingRobloxId}\``;

  const ButtonsActionRow = new ActionRowBuilder<ButtonBuilder>().setComponents(
    new ButtonBuilder()
      .setLabel("Confirm and Overwrite")
      .setCustomId("confirm-overwrite-link")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setLabel("Cancel")
      .setCustomId("cancel-overwrite-link")
      .setStyle(ButtonStyle.Secondary)
  );

  const PromptContainer = new WarnContainer()
    .useInfoTemplate(
      "AdminRobloxAccountOverwritePrompt",
      TargetUserId,
      FormattedExistingAccount,
      FormattedNewAccount
    )
    .setFooter("*This prompt will automatically cancel after 5 minutes of inactivity.*")
    .attachPromptActionRows(ButtonsActionRow);

  const PromptReply = await CmdInteract.editReply({
    flags: EphemeralV2Flags,
    components: [PromptContainer],
  });

  return PromptReply.awaitMessageComponent({
    componentType: ComponentType.Button,
    time: OverwritePromptTimeoutMs,
  })
    .then(async (ButtonAction) => {
      await ButtonAction.deferUpdate();
      if (ButtonAction.customId === "confirm-overwrite-link") {
        await SetLinkedRobloxAccount(
          { guildId: TargetGuildId, user: { id: TargetUserId } },
          NewRobloxId
        );

        return ButtonAction.editReply({
          flags: EphemeralV2Flags,
          components: [
            new SuccessContainer().useTemplate(
              "AdminRobloxAccountConnected",
              FormattedNewAccount,
              TargetUserId
            ),
          ],
        });
      }

      return ButtonAction.editReply({
        flags: EphemeralV2Flags,
        components: [new InfoContainer().useInfoTemplate("AdminRobloxAccountLinkCancelled")],
      });
    })
    .catch((Err) =>
      HandleActionCollectorExceptions(Err, () =>
        CmdInteract.editReply({
          flags: EphemeralV2Flags,
          components: DisableMessageComponents(PromptReply.components.map((Comp) => Comp.toJSON())),
        })
      )
    );
}

/**
 * Validates the target Roblox username, checks for an existing link in the target guild,
 * prompts for private confirmation if an overwrite is required, and links the Roblox account.
 * @param CmdInteract - The slash command interaction.
 * @param TargetUserId - The Discord user Id to link.
 * @param TargetGuildId - The Discord guild Id where the linkage applies.
 * @param InputUsername - The Roblox username to link.
 * @returns The resulting interaction reply.
 */
export async function ExecuteManualRobloxLink(
  CmdInteract: SlashCommandInteraction<"cached">,
  TargetUserId: string,
  TargetGuildId: string,
  InputUsername: string
) {
  if (await HandleInvalidUsername(CmdInteract, InputUsername)) {
    return;
  }

  await CmdInteract.deferReply({ flags: EphemeralV2Flags });

  const [AccountRobloxId] = await GetIdByUsername(InputUsername, true);
  const [RobloxAccountInfo, ExistingRobloxId] = await Promise.all([
    GetUserInfo(AccountRobloxId),
    IsUserLoggedIn({ guildId: TargetGuildId, user: { id: TargetUserId } }),
  ]);

  const FormattedNewAccount = FormatUsername(RobloxAccountInfo, false, true);

  if (ExistingRobloxId === AccountRobloxId) {
    return CmdInteract.editReply({
      flags: EphemeralV2Flags,
      components: [
        new InfoContainer().useInfoTemplate(
          "AdminRobloxAccountAlreadyLinkedSame",
          TargetUserId,
          FormattedNewAccount
        ),
      ],
    });
  }

  if (ExistingRobloxId > 0) {
    return HandleOverwriteConfirmation(
      CmdInteract,
      TargetUserId,
      TargetGuildId,
      ExistingRobloxId,
      AccountRobloxId,
      FormattedNewAccount
    );
  }

  await SetLinkedRobloxAccount(
    { guildId: TargetGuildId, user: { id: TargetUserId } },
    AccountRobloxId
  );

  return CmdInteract.editReply({
    flags: EphemeralV2Flags,
    components: [
      new SuccessContainer().useTemplate(
        "AdminRobloxAccountConnected",
        FormattedNewAccount,
        TargetUserId
      ),
    ],
  });
}

// ---------------------------------------------------------------------------------------
// Command Handling:
// -----------------
async function Callback(CmdInteract: SlashCommandInteraction<"cached">) {
  const TargetUser = CmdInteract.options.getUser("user", true);
  const InputUsername = CmdInteract.options.getString("username", true);

  if (TargetUser.bot) {
    return new ErrorContainer()
      .useErrTemplate("AdminLinkRobloxTargetIsBot")
      .replyToInteract(CmdInteract, true);
  }

  const TargetMember = await CmdInteract.guild.members.fetch(TargetUser.id).catch(() => null);
  if (!TargetMember) {
    return new ErrorContainer()
      .useErrTemplate("AdminLinkRobloxTargetNotInGuild", TargetUser.id)
      .replyToInteract(CmdInteract, true);
  }

  return ExecuteManualRobloxLink(CmdInteract, TargetUser.id, CmdInteract.guildId, InputUsername);
}

// ---------------------------------------------------------------------------------------
// Command Structure:
// ------------------
const CommandObject: SlashCommandObject<any> = {
  options: {
    cooldown: 5,
    user_perms: [PermissionFlagsBits.Administrator],
  },
  callback: Callback,
  autocomplete: Autocomplete,

  data: new SlashCommandBuilder()
    .setName("admin-link-roblox")
    .setDescription(
      "Manually link a Roblox account to a member in this server, skipping verification."
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setContexts(InteractionContextType.Guild)
    .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
    .addUserOption((Opt) =>
      Opt.setName("user")
        .setDescription("The target server member to link their Roblox account.")
        .setRequired(true)
    )
    .addStringOption((Option) =>
      Option.setName("username")
        .setDescription("The Roblox username of the target.")
        .setMinLength(3)
        .setMaxLength(20)
        .setRequired(true)
        .setAutocomplete(true)
    ),
};

// ---------------------------------------------------------------------------------------
export default CommandObject;
