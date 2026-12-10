/** Shared protocol types between Cloudflare Worker Hub and Device Agents. */

export interface Env {
  DEVICE_HUB: DurableObjectNamespace;
  TELEGRAM_BOT_TOKEN: string;
  AUTHORIZED_USER_ID: string;
  DEVICE_AUTH_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  TELEGRAM_EDIT_MIN_INTERVAL_MS?: string;
  STALL_TIMEOUT_SECONDS?: string;
}

export type TaskStatus = "active" | "waiting" | "paused" | "complete" | "error" | "removed";

export interface DownloadTaskDTO {
  gid: string;
  status: TaskStatus;
  filename: string;
  total_length: number;
  completed_length: number;
  download_speed: number;
  upload_speed: number;
  connections: number;
  dir_path: string;
  file_path: string;
  error_code?: string | null;
  error_message?: string | null;
}

export interface DeviceMetricsDTO {
  device_id: string;
  name: string;
  platform: string;
  aria2_version: string;
  free_bytes: number;
  total_bytes: number;
  download_speed: number;
  num_active: number;
  num_waiting: number;
  num_stopped: number;
  git_commit?: string;
  gdown_available?: boolean;
}

export type AgentInboundMessage =
  | {
      type: "hello";
      device: DeviceMetricsDTO;
      tasks: DownloadTaskDTO[];
      just_updated?: { from_commit?: string; to_commit?: string };
    }
  | {
      type: "heartbeat";
      device: DeviceMetricsDTO;
      tasks: DownloadTaskDTO[];
    }
  | {
      type: "task_event";
      device_id: string;
      event: "completed" | "failed" | "stalled";
      task: DownloadTaskDTO;
      stalled_seconds?: number;
    }
  | {
      type: "device_alert";
      device_id: string;
      level: "info" | "warning" | "error";
      message: string;
      task?: DownloadTaskDTO;
    }
  | {
      type: "rpc_result";
      request_id: string;
      device_id: string;
      ok: boolean;
      error?: string;
      task?: DownloadTaskDTO;
      tasks?: DownloadTaskDTO[];
      device?: DeviceMetricsDTO;
      previous_gid?: string;
      replaced_in_place?: boolean;
      queued?: number;
      failed?: number;
      succeeded?: number;
      errors?: Array<{ url: string; error: string }>;
      data?: Record<string, unknown>;
    }
  | {
      type: "pty_output";
      device_id: string;
      session_id: string;
      data_b64: string;
    }
  | {
      type: "pty_exit";
      device_id: string;
      session_id: string;
      exit_code: number;
    };

export type HubOutboundCommand =
  | {
      type: "rpc";
      request_id: string;
      action:
        | "queue_download"
        | "batch_queue_download"
        | "batch_task_action"
        | "pause"
        | "resume"
        | "retry"
        | "cancel"
        | "update_url"
        | "pause_all"
        | "resume_all"
        | "purge_stopped"
        | "get_status"
        | "list_tasks"
        | "exec_tool";
      payload?: {
        url?: string;
        filename?: string;
        engine?: string;
        dir?: string;
        gid?: string;
        gids?: string[];
        op?: string;
        items?: Array<{
          url: string;
          filename?: string;
          engine?: string;
          dir?: string;
        }>;
        delete_partial?: boolean;
        tool?: string;
        args?: Record<string, unknown>;
      };
    }
  | {
      type: "ack";
      ts: number;
    }
  | {
      type: "set_live_mode";
      enabled: boolean;
      ttl_seconds?: number;
    };

export interface StoredDevice {
  device_id: string;
  name: string;
  platform: string;
  last_seen: number;
  online: number;
  aria2_version: string;
  free_bytes: number;
  total_bytes: number;
  download_speed: number;
  num_active: number;
  num_waiting: number;
  gdown_available?: number;
}

export interface StoredTaskCard {
  task_key: string;
  device_id: string;
  gid: string;
  chat_id: number;
  message_id: number;
  filename: string;
  status: TaskStatus;
  total_length: number;
  completed_length: number;
  download_speed: number;
  connections: number;
  dir_path: string;
  file_path: string;
  error_message: string | null;
  last_rendered_hash: string;
  last_edit_ts: number;
  terminal_notified: number;
}
