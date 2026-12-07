ALTER TABLE "StatusUpdate"
ALTER COLUMN "text" DROP NOT NULL,
ADD COLUMN "imageUrl" TEXT,
ADD CONSTRAINT "StatusUpdate_text_or_image_check"
CHECK ("text" IS NOT NULL OR "imageUrl" IS NOT NULL);

CREATE TABLE "SocialPost" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "caption" VARCHAR(2200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SocialPost_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SocialPostImage" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    CONSTRAINT "SocialPostImage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SocialPostLike" (
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SocialPostLike_pkey" PRIMARY KEY ("postId", "userId")
);

CREATE TABLE "SocialPostComment" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "text" VARCHAR(1000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SocialPostComment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SocialPostView" (
    "postId" TEXT NOT NULL,
    "viewerId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SocialPostView_pkey" PRIMARY KEY ("postId", "viewerId")
);

CREATE INDEX "SocialPost_authorId_createdAt_idx" ON "SocialPost"("authorId", "createdAt");
CREATE INDEX "SocialPost_createdAt_idx" ON "SocialPost"("createdAt");
CREATE UNIQUE INDEX "SocialPostImage_postId_position_key" ON "SocialPostImage"("postId", "position");
CREATE INDEX "SocialPostImage_postId_idx" ON "SocialPostImage"("postId");
CREATE INDEX "SocialPostLike_userId_createdAt_idx" ON "SocialPostLike"("userId", "createdAt");
CREATE INDEX "SocialPostComment_postId_createdAt_idx" ON "SocialPostComment"("postId", "createdAt");
CREATE INDEX "SocialPostComment_authorId_createdAt_idx" ON "SocialPostComment"("authorId", "createdAt");
CREATE INDEX "SocialPostView_viewerId_viewedAt_idx" ON "SocialPostView"("viewerId", "viewedAt");

ALTER TABLE "SocialPost" ADD CONSTRAINT "SocialPost_authorId_fkey"
FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SocialPostImage" ADD CONSTRAINT "SocialPostImage_postId_fkey"
FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SocialPostLike" ADD CONSTRAINT "SocialPostLike_postId_fkey"
FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SocialPostLike" ADD CONSTRAINT "SocialPostLike_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SocialPostComment" ADD CONSTRAINT "SocialPostComment_postId_fkey"
FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SocialPostComment" ADD CONSTRAINT "SocialPostComment_authorId_fkey"
FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SocialPostView" ADD CONSTRAINT "SocialPostView_postId_fkey"
FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SocialPostView" ADD CONSTRAINT "SocialPostView_viewerId_fkey"
FOREIGN KEY ("viewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
