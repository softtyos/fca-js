import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import type { SessionContext } from "../SessionContext";

export function createSocialApis(ctx: SessionContext) {
  async function followUser(userId: string, follow = true): Promise<unknown> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("FOLLOW_USER"),
      variables: JSON.stringify({
        input: {
          subscribe_location: "PROFILE",
          subscribee_id: userId,
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
        follow,
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function commentPost(feedbackId: string, message: string): Promise<unknown> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("POST_COMMENT"),
      variables: JSON.stringify({
        input: {
          feedback_id: feedbackId,
          message: { text: message },
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function createNote(text: string): Promise<unknown> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("NOTES_CREATE"),
      variables: JSON.stringify({
        input: {
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
          description: text,
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  async function deleteNote(noteId: string): Promise<unknown> {
    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: ctx.protocol.getDocId("NOTES_DELETE"),
      variables: JSON.stringify({
        input: {
          actor_id: ctx.userId,
          client_mutation_id: ctx.generateOfflineThreadingId(),
          note_id: noteId,
        },
      }),
    });
    return parseFacebookJson(res.data);
  }

  return {
    followUser,
    commentPost,
    createNote,
    deleteNote,
  };
}
