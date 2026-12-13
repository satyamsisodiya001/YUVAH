# Deploy (do not drag and drop: the form's server code would not be built)
1. neon.com: create a project (US East, Ohio, matches Netlify’s default function region). Copy the pooled connection string.
2. Upload this folder to a private GitHub repository.
3. Netlify: Add new project > Import from GitHub. Leave the build command empty.
4. Netlify > Project configuration > Environment variables:
   DATABASE_URL    = your Neon connection string
   ADMIN_PASSCODE  = a long passcode (12+ characters)
5. Trigger a new deploy. Tables are created automatically.

Form: https://YOURSITE.netlify.app    Admin: https://YOURSITE.netlify.app/admin.html
