/** Shared Trello app settings. The API key is shared by all users; each user has their own token. */

export const TRELLO_APP_NAME = "ClearPath Project & Benefits Solutions";

/** Trello authorize URL. The user signs in to Trello and allows read and write access. */
export function trelloAuthorizeUrl(returnUrl: string, apiKey: string = process.env.TRELLO_API_KEY || ""): string {
  return (
    "https://trello.com/1/authorize?expiration=never&scope=read,write&response_type=token" +
    `&key=${encodeURIComponent(apiKey)}` +
    `&name=${encodeURIComponent(TRELLO_APP_NAME)}` +
    `&return_url=${encodeURIComponent(returnUrl)}`
  );
}
