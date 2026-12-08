import { ValidationError } from "../../errors/FcaError";
import { DEFAULT_DOC_IDS, LIGHTSPEED_CONSTANTS, type DocIdKey, type TaskLabelKey } from "../../protocol/docIds";
import { FB_ENDPOINTS } from "../../protocol/endpoints";
import { parseFacebookJson } from "../../protocol/parsers/responseSanitizer";
import type { SessionContext } from "../SessionContext";

/**
 * Extensibility escape hatches (analogous to zca-js's `custom.ts`).
 * Allows host apps to call arbitrary Facebook GraphQL queries/mutations or Lightspeed MQTT tasks
 * while inheriting CookieVault, BrowserProfile, Proxy, Pacing, fb_dtsg, and errorClassifier.
 */
export function createCustomApis(ctx: SessionContext) {
  async function callGraphQL<T = Record<string, unknown>>(
    docIdOrKey: DocIdKey | string,
    variables: Record<string, unknown> = {}
  ): Promise<T> {
    if (!docIdOrKey) {
      throw new ValidationError("docIdOrKey is required");
    }

    const resolvedDocId =
      docIdOrKey in DEFAULT_DOC_IDS
        ? ctx.protocol.getDocId(docIdOrKey as DocIdKey)
        : docIdOrKey;

    const res = await ctx.httpClient.postForm<string>(FB_ENDPOINTS.GRAPHQL, {
      ...ctx.getBaseForm(),
      doc_id: resolvedDocId,
      variables: JSON.stringify(variables),
    });

    return parseFacebookJson<T>(res.data);
  }

  async function callLightspeed(
    taskLabelOrKey: TaskLabelKey | string,
    payload: Record<string, unknown>,
    queueName: string,
    timeoutMs?: number
  ): Promise<unknown> {
    if (!ctx.mqttTransport) {
      throw new ValidationError("callLightspeed requires an active MQTT connection");
    }
    if (!taskLabelOrKey) {
      throw new ValidationError("taskLabelOrKey is required");
    }

    const resolvedLabel =
      taskLabelOrKey in LIGHTSPEED_CONSTANTS.TASK_LABELS
        ? ctx.protocol.getTaskLabel(taskLabelOrKey as TaskLabelKey)
        : taskLabelOrKey;

    return ctx.mqttTransport.publishLightspeedRequest(
      {
        app_id: ctx.protocol.appId,
        payload: {
          tasks: [
            {
              label: resolvedLabel,
              payload: JSON.stringify(payload),
              queue_name: queueName,
              task_id: 0,
            },
          ],
          version_id: ctx.protocol.versionId,
        },
        type: 3,
      },
      timeoutMs
    );
  }

  return {
    callGraphQL,
    callLightspeed,
  };
}
