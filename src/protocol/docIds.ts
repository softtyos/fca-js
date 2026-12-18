import type { ProtocolOverrides } from "../types/auth";

export const DEFAULT_DOC_IDS = {
  // Threads & History
  GET_THREAD_LIST: "3426149104143726",
  GET_THREAD_INFO: "3449967031715030",
  GET_THREAD_HISTORY: "1498317363570230",
  MQTT_SEQ_ID_SYNC: "3336396659757871",

  // Messaging & Reactions & Themes & Notes
  SET_MESSAGE_REACTION: "1491398900900362",
  THREAD_THEME_LIST: "24474714052117636",
  NOTES_CREATE: "30899655739648624",
  NOTES_DELETE: "24060573783603122",
  NOTES_CHECK: "9532619970198958",

  // Stickers
  STICKER_SEARCH: "24004987559125954",
  STICKER_PACK_LIST: "10095807770482952",
  STICKER_STORE_PACKS: "29237828849196584",
  STICKER_PACK_ADD: "9898634630218439",
  STICKER_AI_GENERATE: "9877489362345320",
  STICKER_PACK_CONTENT: "23982341384707469",
  STICKER_TRENDING: "24151467751156443",

  // Social / Friends / Stories / Posts
  FRIENDS_LIST: "24284308334517545",
  FRIEND_REQUESTS_LIST: "9103543533085580",
  FRIEND_SENT_REQUESTS_LIST: "24098114959819201",
  FRIEND_CANCEL_SENT_REQUEST: "24136270919337220",
  FRIEND_REQUEST_ACCEPT: "24630768433181357",
  FRIEND_REQUEST_DELETE: "24492266383698794",
  FRIEND_SUGGESTIONS: "9917809191634193",
  FRIEND_SEND_REQUEST: "23982103144788355",
  FRIEND_UNFRIEND: "24529727049989027",
  USER_SEARCH: "24256145360679424",
  USER_PROFILE_LOOKUP: "24476152988667397",
  FOLLOW_USER: "25472099855769847",
  STORY_REACT: "9697491553691692",
  STORY_REPLY: "24226878183562473",
  POST_REACT: "9280923475280911",
  POST_COMMENT: "6993516810709754",
  COMMENT_REPLY: "7189445221121401",
  POST_SHARE: "28939050904374351",
  POST_DETAILS: "24312790125008112",
  PROFILE_FEED: "24511092815179103",
  POST_REACTORS: "24189100347391205",
  POST_COMMENTS: "24201982712773310",

  // Facebook Groups (Community Groups)
  GROUPS_JOINED_LIST: "24355129097431201",
  GROUP_SEARCH: "24389011227398115",
  GROUP_INFO: "24391288193817204",
  GROUP_JOIN: "24401928359418229",
  GROUP_LEAVE: "24412839191659330",
  GROUP_INVITE_MEMBERS: "24429182756691042",
  GROUP_FEED: "24438192022457118",
  GROUP_MEMBERS_LIST: "24449102988031224",

  // Pages & Fanpages
  PAGE_LIKE_FOLLOW: "24461092853501928",
  PAGE_INVITE_FRIENDS: "24472918285649102",
  PAGE_FEED: "24483910217881920",

  // Realtime Gateway Subscriptions
  RT_USER_ACTIVITY: "9525970914181809",
  RT_ACTOR_GATEWAY: "24191710730466150",
  RT_NOTIFICATIONS_LIVE: "9784489068321501",
  RT_FRIEND_CONFIRM: "9687616244672204",
  RT_FRIEND_RECEIVE: "24047008371656912",
  RT_CALL_BLOCKED: "24429620016626810",
  RT_CHAT_TABS_NOTIF: "23885219097739619",
  RT_BATCH_NOTIF_STATE: "30300156509571373",
  RT_NOTIF_STATE: "23864641996495578",
  RT_FRIEND_NOTIF_STATE: "9754477301332178",
} as const;

export const LIGHTSPEED_CONSTANTS = {
  APP_ID: "2220391788200892",
  VERSION_ID: "9523201934447612",
  TASK_LABELS: {
    SEND_MESSAGE: "46",
    SET_REACTION: "29",
    EDIT_MESSAGE: "742",
    CHANGE_THREAD_NAME: "32",
    CHANGE_NICKNAME: "44",
    CHANGE_EMOJI: "100003",
    CHANGE_THEME: "43",
    ADD_PARTICIPANTS: "23",
    REMOVE_PARTICIPANT: "140",
    CHANGE_ADMIN_STATUS: "25",
    CHANGE_APPROVAL_MODE: "192",
    SHARE_CONTACT: "359",
    PIN_MESSAGE: "430",
    UNPIN_MESSAGE: "431",
    SET_PINNED_SEARCH: "751",
  },
} as const;

export const MQTT_CONSTANTS = {
  MQTT_APP_ID: "219994525426954",
  MQTT_CAPABILITIES: 3,
  MQTT_ENDPOINT_CAPABILITIES: 10,
} as const;

export type DocIdKey = keyof typeof DEFAULT_DOC_IDS;
export type TaskLabelKey = keyof typeof LIGHTSPEED_CONSTANTS.TASK_LABELS;

export const DEFAULT_FRIENDLY_NAMES: Partial<Record<DocIdKey, string>> = {
  GET_THREAD_LIST: "MessengerGraphQLThreadlistFetcher",
  GET_THREAD_INFO: "MessengerGraphQLThreadFetcher",
  GET_THREAD_HISTORY: "MessengerGraphQLThreadFetcher",
  MQTT_SEQ_ID_SYNC: "MessengerGraphQLThreadlistFetcher",
  SET_MESSAGE_REACTION: "CometMessengerMessageReactionMutation",
  FRIENDS_LIST: "FriendingCometAllFriendsPaginationQuery",
  FRIEND_REQUESTS_LIST: "FriendingCometIncomingRequestsQuery",
  FRIEND_SENT_REQUESTS_LIST: "FriendingCometOutgoingRequestsQuery",
  FRIEND_CANCEL_SENT_REQUEST: "FriendingCometFriendRequestCancelMutation",
  FRIEND_REQUEST_ACCEPT: "FriendingCometFriendRequestConfirmMutation",
  FRIEND_REQUEST_DELETE: "FriendingCometFriendRequestDeleteMutation",
  FRIEND_SUGGESTIONS: "FriendingCometFriendSuggestionsQuery",
  FRIEND_SEND_REQUEST: "FriendingCometFriendRequestSendMutation",
  FRIEND_UNFRIEND: "FriendingCometUnfriendMutation",
  USER_SEARCH: "SearchCometResultsInitialResultsQuery",
  USER_PROFILE_LOOKUP: "ProfileCometHeaderQuery",
  FOLLOW_USER: "CometUserFollowMutation",
  POST_REACT: "CometUFIFeedbackReactMutation",
  POST_COMMENT: "CometUFICommentCreateMutation",
  COMMENT_REPLY: "CometUFICommentCreateMutation",
  POST_SHARE: "CometShareMutation",
  PROFILE_FEED: "ProfileCometTimelineFeedRefetchQuery",
  POST_REACTORS: "CometUFIDialogReactionsListQuery",
  POST_COMMENTS: "CometUFICommentsProviderQuery",
  GROUPS_JOINED_LIST: "GroupsCometJoinedGroupsQuery",
  GROUP_SEARCH: "GroupsCometSearchResultsQuery",
  GROUP_INFO: "GroupsCometHeaderQuery",
  GROUP_JOIN: "CometGroupJoinMutation",
  GROUP_LEAVE: "CometGroupLeaveMutation",
  GROUP_INVITE_MEMBERS: "GroupsCometInviteMembersMutation",
  GROUP_FEED: "GroupsCometCrossGroupFeedPaginationQuery",
  GROUP_MEMBERS_LIST: "GroupsCometMembersListPaginationQuery",
  PAGE_LIKE_FOLLOW: "PagesCometLikeMutation",
  PAGE_INVITE_FRIENDS: "PagesCometInviteFriendsMutation",
  PAGE_FEED: "ProfileCometTimelineFeedRefetchQuery",
};

export class ProtocolRegistry {
  private readonly docIds: Record<string, string>;
  private readonly docIdToFriendlyName: Record<string, string>;
  public readonly appId: string;
  public readonly versionId: string;
  public readonly mqttAppId: string;
  public readonly mqttCapabilities: number;
  public readonly mqttEndpointCapabilities: number;
  private readonly taskLabels: Record<string, string>;

  constructor(overrides?: ProtocolOverrides) {
    this.docIds = { ...DEFAULT_DOC_IDS };
    if (overrides?.docIds) {
      for (const [k, v] of Object.entries(overrides.docIds)) {
        if (typeof v === "string" && v.length > 0) {
          this.docIds[k] = v;
        }
      }
    }

    this.docIdToFriendlyName = {};
    for (const [key, friendly] of Object.entries(DEFAULT_FRIENDLY_NAMES)) {
      if (!friendly) continue;
      const defaultDocId = DEFAULT_DOC_IDS[key as DocIdKey];
      if (defaultDocId) {
        this.docIdToFriendlyName[defaultDocId] = friendly;
      }
      const activeDocId = this.docIds[key];
      if (activeDocId) {
        this.docIdToFriendlyName[activeDocId] = friendly;
      }
    }

    this.appId = overrides?.lightspeed?.appId ?? LIGHTSPEED_CONSTANTS.APP_ID;
    this.versionId = overrides?.lightspeed?.versionId ?? LIGHTSPEED_CONSTANTS.VERSION_ID;
    this.mqttAppId = overrides?.mqtt?.appId ?? MQTT_CONSTANTS.MQTT_APP_ID;
    this.mqttCapabilities = overrides?.mqtt?.capabilities ?? MQTT_CONSTANTS.MQTT_CAPABILITIES;
    this.mqttEndpointCapabilities =
      overrides?.mqtt?.endpointCapabilities ?? MQTT_CONSTANTS.MQTT_ENDPOINT_CAPABILITIES;

    this.taskLabels = { ...LIGHTSPEED_CONSTANTS.TASK_LABELS };
    if (overrides?.lightspeed?.taskLabels) {
      for (const [k, v] of Object.entries(overrides.lightspeed.taskLabels)) {
        if (typeof v === "string" && v.length > 0) {
          this.taskLabels[k] = v;
        }
      }
    }
  }

  public getDocId(key: DocIdKey): string {
    return this.docIds[key];
  }

  public getFriendlyName(docId: string): string | undefined {
    return this.docIdToFriendlyName[docId];
  }

  public getTaskLabel(key: TaskLabelKey): string {
    return this.taskLabels[key];
  }
}
