// Placeholder for external API keys and OAuth credentials
// In a real environment, these would be loaded via dotenv

export const config = {
  // Google API credentials
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || 'placeholder_client_id',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || 'placeholder_client_secret',
    redirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3001/api/auth/google/callback',
  },
  
  // Trello API credentials
  trello: {
    apiKey: process.env.TRELLO_API_KEY || 'placeholder_trello_api_key',
    apiToken: process.env.TRELLO_API_TOKEN || 'placeholder_trello_api_token',
    workspaceId: process.env.TRELLO_WORKSPACE_ID || 'placeholder_workspace_id',
  }
};
