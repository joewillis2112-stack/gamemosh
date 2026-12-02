# Roblox chat: what Claude Studio matches (2026-12-01) [Studio]

Sources: Roblox's creator docs (`content/en-us/reference/engine/classes/{TextChatService,TextChannel,TextSource,TextChatMessage,TextChatCommand,TextChatMessageProperties,ChatWindowConfiguration,ChatInputBarConfiguration,BubbleChatConfiguration,Chat,Player}.yaml`, `enums/{TextChatMessageStatus,ChatColor,ChatCallbackType,ChatVersion}.yaml`), and Roblox's API dump (`Full-API-Dump.json`: members, security and defaults). The guides under `content/en-us/chat/` aren't in the local clone, so nothing here comes from them.

Marks: **DOC** is a quote or a close paraphrase of the reference. **DUMP** comes from the API dump. **OURS** is our choice where Roblox's behaviour can't apply here (one page is the server and the only client) or isn't documented. **UNSURE** means I don't know Roblox's behaviour and picked one.

Code: `web/datamodel.js` holds the classes. `luau/lib_chat.h` is the message pipeline; it is Luau because scripts' callbacks are kept there. `web/runtime/chat.js` is the UI. Tests: `test/chat.test.mjs`, `test/scenarios/chat.mjs`.

## Classes and defaults (DUMP)
- **TextChatService** (service):
  - ChatVersion is read-only to scripts (write security is RobloxScriptSecurity). Class default: LegacyChatService.
    - OURS: TextChatService here, because a place made in Claude Studio is a new place.
  - CreateDefaultCommands true; CreateDefaultTextChannels true.
  - ChatTranslationEnabled is true in the dump. OURS: false, since nothing translates here.
- **TextChannel:** AddPlayersOnJoin false. DirectChatRequester is read-only.
- **TextSource:** CanSend true. UserId is read-only. Not creatable.
- **TextChatMessage:** every listed property is writable by scripts (DUMP security None/None). Timestamp is a DateTime. Not creatable.
- **The four configurations** (not creatable):

  | Configuration | Defaults |
  |---|---|
  | ChatWindowConfiguration | BackgroundColor3 (25,27,29); BackgroundTransparency 0.3; TextSize 14; Left / Top; scales 1 |
  | ChatInputBarConfiguration | KeyboardKeyCode Slash; BackgroundTransparency 0.2 |
  | BubbleChatConfiguration | Enabled true; BubbleDuration 15; MaxBubbles 3; MaxDistance 100; MinimizeDistance 40; AdorneeName HumanoidRootPart |
  | ChannelTabsConfiguration | Enabled false |

  The docs page for BubbleChatConfiguration says Enabled false and BubbleDuration 30. We follow the dump.
- **Chat** (legacy service): BubbleChatEnabled false. LoadDefaultChat true and "not writable by scripts at runtime" (DOC).

## Default channels and commands (DOC: CreateDefaultTextChannels / CreateDefaultCommands)
- **Channels:** a Folder `TextChannels` holds RBXGeneral and RBXSystem.
- **Team channels:** `RBXTeam<TeamColor name>` exists "when a TeamColor is in use by any Team". It holds TextSources for "all non-Neutral players with the matching TeamColor" and is "removed if there are no remaining teams" of that colour.
- **Whisper channels:** `RBXWhisper:<id1>_<id2>`, removed "when either player leaves".
- **Default callbacks:** each default channel's behaviour is "its internally bound TextChannel.OnIncomingMessage" (scripts can overwrite it):
  - RBXGeneral gives PrefixText a font colour tag: the player's name colour, or their TeamColor.
  - RBXSystem colours Text light grey, or red "if Metadata contains the word "Error"".
  - Team channels prefix "[Team]".
  - Whisper channels show whether the local user sent or received the message.
  - OURS: all the colours are from our palette, chosen by our own hash. Whisper prefixes read "To x" / "From x".
- **Commands:** a Folder `TextChatCommands` holds:

  | Command | Aliases | Here |
  |---|---|---|
  | RBXClearCommand | /clear /cls | clears the window |
  | RBXConsoleCommand | /console | OURS: opens the editor's Output when Play has one |
  | RBXEmoteCommand | /emote /e | OURS: no emotes here, so it shows a red system line |
  | RBXHelpCommand | /help /? | OURS: lists the enabled, visible commands as a system message |
  | RBXMuteCommand | /mute /m | mutes another player; muting yourself is an error |
  | RBXTeamCommand | /team /t | toggles the team channel as the bar's target |
  | RBXUnmuteCommand | /unmute /um | unmutes |
  | RBXVersionCommand | /version /v | shows a version line |
  | RBXWhisperCommand | /whisper /w | makes the whisper channel and targets it; whispering to yourself is an error |

  The aliases come with their slashes. UNSURE: the docs' table writes them without the "/", but its examples use "/e" and "/kill".
- **Alias matching** (DOC TextChatCommand.SecondaryAlias): "case-insensitive, and the alias must be followed by the end of the message or a space".

## SendAsync, step by step
1. **Sender:** "The corresponding TextSource of the user with TextSource.CanSend = true must be in that channel" (DOC).
   - OURS: without one, Status is InvalidTextChannelPermissions and nothing is sent.
2. **Metadata over 200 characters** (DOC): "the sender will receive a TextChatMessage with the Metadata and Text properties set to empty strings". The message isn't sent.
3. **Commands:** when the text matches an enabled command, "the message is not sent and instead TextChatCommand.Triggered is fired" (DOC), with (originTextSource, unfilteredText).
   - UNSURE: what SendAsync returns in that case. Here it returns the message with Status Success.
4. **SendingMessage** fires (DOC: "when SendAsync() is called by the sending client").
5. **OnIncomingMessage runs twice on the sender** (DOC): "first when the message is initially sent and received locally, and again when the client receives the result of the filtered message".
   - The TextChatService callback runs before the channel's ("always run after").
   - A returned TextChatMessageProperties is merged; empty strings are ignored (DOC).
   - OURS: the merge is into the same message, where Roblox "create[s] a new TextChatMessage".
6. **Server** (one frame later):
   - The text is unfiltered (OURS: there's no filter).
   - Rich text the user typed is escaped. UNSURE whether Roblox's Text holds it escaped.
   - ShouldDeliverCallback(message, textSource) runs for each TextSource; "the sender will see the message regardless" (DOC).
7. **Client:** Status becomes Success and OnIncomingMessage runs again. Then MessageReceived fires on the channel, then on TextChatService.
   - UNSURE: the order of those two MessageReceived events.
8. **Window:** OnChatWindowAdded may return ChatWindowMessageProperties, kept as `message.ChatWindowMessageProperties` (DOC).
9. **Bubble:** when bubbles are enabled, the bubble goes over the sender's character. OnBubbleAdded(message, nil) runs for a player's message (DOC: "adornee will be nil").

Error handling (OURS): a callback's error is reported like a script error, and the message carries on without that callback's result.

## Other methods
- **DisplaySystemMessage** (DOC): "only visible to that user and aren't automatically filtered". It goes through the same callbacks and events at once, without yielding.
- **DisplayBubble(partOrCharacter, message):** shows the bubble and "fires the BubbleDisplayed event"; it works for NPCs.
  - OnBubbleAdded's adornee is the given part or character.
- **AddUserAsync** (DOC): adds a TextSource, or returns the existing one; "If the user ... isn't in the server, this returns a tuple nil, false". The TextSource's Name is the DisplayName (DOC TextSource).
- **SetDirectChatRequester:** adds the requester as a TextSource "When called on a TextChannel that is parented to TextChatService and has no existing TextSources" (DOC).
- **CanUserChatAsync / CanUsersChatAsync:** these error when a user isn't in the server (DOC). Otherwise they return true (OURS: no parental controls).
- **CanUsersDirectChatAsync:** returns the ids that are in the server (OURS).
- **GetChatGroupsAsync:** one group (OURS).
- **ChatWindowConfiguration:DeriveNewMessageProperties()** returns a new ChatWindowMessageProperties (DOC).

## The input bar and Player.Chatted
- **Player.Chatted:** "fires when a Player types a message and presses Enter in Roblox's provided chat bar" (DOC). So it fires for typed messages only, commands included (UNSURE for commands). It does not fire for SendAsync from a script.
- **Where a message goes:** ChatInputBarConfiguration.TargetTextChannel, then the channel /t or /w chose, then RBXGeneral (DOC TargetTextChannel).
- **Focusing the bar:** "/" focuses it, and so does KeyboardKeyCode ("in addition to the / key", DOC). IsFocused follows (DOC).
- **SetCoreGuiEnabled(Chat, false)** hides the window and the bar (DOC Player.Chatted mentions it).

## The legacy Chat service
- **Chat:Chat(part, message, color)** "fires the Chatted event", and the legacy BubbleChat script shows a bubble over the part (DOC).
  - OURS: our bubbles draw it unless TextChatService bubbles are disabled. The colour: Green and Red tint the text; Blue (the default) and White leave it plain.
- **Filters:** FilterStringAsync, FilterStringForBroadcast and FilterStringForPlayerAsync return the text after checking their Player arguments (OURS: there's no filter).
- **RegisterChatCallback / InvokeChatCallback:** Invoke raises "an error if no function has been registered" (DOC).
- **SetBubbleChatSettings:** its table drives the bubbles when ChatVersion is LegacyChatService (OURS).
- **Typing under legacy chat:** the line shows in the window and Player.Chatted fires. A bubble shows when Chat.BubbleChatEnabled is on.
  - Not yet: the legacy ChatService's Lua modules (ChatServiceRunner, ChatModules).

## The look (OURS; RESEARCH.md §1)
- **What's ours:** paper cards in Lexend with ink text, names in our palette, a pill input with a coral send button, paper bubbles with a tail, and a two-bubble chat mark beside the menu button.
- **Script colours:** a configuration's or message properties' colours, sizes and fonts are drawn as a script sets them. Left at Roblox's defaults (the dark (25,27,29) window and the BuilderSans font), they're drawn in our look.
- **OURS behaviour:**
  - Only the button shows until there's a message.
  - The window fades after 20 s idle and comes back on news, a hover or focus.
  - The window keeps 100 lines.
  - It starts open on a desktop and closed on a phone.
  - A coral dot on the button marks unread news.

## Not yet
- ChannelTabsConfiguration's tabs.
- TextChannelWindow.
- A custom ChatInputBarConfiguration.TextBox.
- Autocomplete.
- Translations.
- The legacy ChatService modules.
- Emotes.
- Bubble scaling with distance.
- LocalPlayerStudsOffset in camera axes (only its height is used).
