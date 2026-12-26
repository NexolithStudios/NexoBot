/** Who is acting, and in which server. */
export interface Actor {
  readonly serverId: string;
  readonly userId: string;
  readonly roleIds: readonly string[];
  readonly ownsServer: boolean;
}
