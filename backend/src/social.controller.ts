import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import {
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import type { Express, Request } from 'express';
import { AuthGuard } from './auth.guard';
import { SocialService } from './social.service';
import { VerifiedMemberGuard } from './verified-member.guard';

class CreateStatusDto {
  @IsString()
  @Length(1, 500)
  @Matches(/\S/)
  text!: string;
}

class CreateImageStatusDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  text?: string;
}

class CreatePostDto {
  @IsOptional()
  @IsString()
  @MaxLength(2200)
  caption?: string;
}

class CreatePostCommentDto {
  @IsString()
  @Length(1, 1000)
  @Matches(/\S/)
  text!: string;
}

const imageFileFilter = (
  _request: Request,
  file: Express.Multer.File,
  callback: (error: Error | null, acceptFile: boolean) => void,
) => {
  callback(
    null,
    ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype),
  );
};

@Controller('social')
@UseGuards(AuthGuard, VerifiedMemberGuard)
export class SocialController {
  constructor(private readonly social: SocialService) {}

  @Get('me')
  summary(@Req() req: Request) {
    return this.social.summary(req.user!.id);
  }

  @Get('discover')
  discover(@Req() req: Request, @Query('search') search?: string) {
    return this.social.discover(req.user!.id, search);
  }

  @Get('feed')
  feed(@Req() req: Request) {
    return this.social.feed(req.user!.id);
  }

  @Get('users/:userId')
  publicProfile(@Req() req: Request, @Param('userId') userId: string) {
    return this.social.publicProfile(req.user!.id, userId);
  }

  @Get('users/:userId/posts')
  userPosts(@Req() req: Request, @Param('userId') userId: string) {
    return this.social.posts(req.user!.id, userId);
  }

  @Get('followers')
  followers(@Req() req: Request) {
    return this.social.followers(req.user!.id);
  }

  @Get('following')
  following(@Req() req: Request) {
    return this.social.following(req.user!.id);
  }

  @Get('stories')
  stories(@Req() req: Request) {
    return this.social.stories(req.user!.id);
  }

  @Post('stories')
  createStatus(@Req() req: Request, @Body() body: CreateStatusDto) {
    return this.social.createStatus(req.user!.id, body.text);
  }

  @Post('stories/image')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
      fileFilter: imageFileFilter,
    }),
  )
  createImageStatus(
    @Req() req: Request,
    @Body() body: CreateImageStatusDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file)
      throw new BadRequestException(
        'Choose a JPEG, PNG, or WebP status image up to 5 MB.',
      );
    return this.social.createImageStatus(req.user!.id, file, body.text);
  }

  @Delete('stories/:statusId')
  deleteStatus(@Req() req: Request, @Param('statusId') statusId: string) {
    return this.social.deleteStatus(req.user!.id, statusId);
  }

  @Post('stories/:statusId/view')
  markStoryViewed(@Req() req: Request, @Param('statusId') statusId: string) {
    return this.social.markStoryViewed(req.user!.id, statusId);
  }

  @Get('posts/:postId')
  post(@Req() req: Request, @Param('postId') postId: string) {
    return this.social.post(req.user!.id, postId);
  }

  @Post('posts')
  @UseInterceptors(
    FilesInterceptor('images', 3, {
      limits: { fileSize: 5 * 1024 * 1024, files: 3 },
      fileFilter: imageFileFilter,
    }),
  )
  createPost(
    @Req() req: Request,
    @Body() body: CreatePostDto,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    if (!files?.length)
      throw new BadRequestException(
        'Choose at least one JPEG, PNG, or WebP image.',
      );
    if (files.length > 3)
      throw new BadRequestException('A post can contain up to 3 images.');
    return this.social.createPost(req.user!.id, files, body.caption);
  }

  @Delete('posts/:postId')
  deletePost(@Req() req: Request, @Param('postId') postId: string) {
    return this.social.deletePost(req.user!.id, postId);
  }

  @Post('posts/:postId/view')
  markPostViewed(@Req() req: Request, @Param('postId') postId: string) {
    return this.social.markPostViewed(req.user!.id, postId);
  }

  @Post('posts/:postId/like')
  likePost(@Req() req: Request, @Param('postId') postId: string) {
    return this.social.likePost(req.user!.id, postId);
  }

  @Delete('posts/:postId/like')
  unlikePost(@Req() req: Request, @Param('postId') postId: string) {
    return this.social.unlikePost(req.user!.id, postId);
  }

  @Get('posts/:postId/comments')
  postComments(@Req() req: Request, @Param('postId') postId: string) {
    return this.social.postComments(req.user!.id, postId);
  }

  @Post('posts/:postId/comments')
  createPostComment(
    @Req() req: Request,
    @Param('postId') postId: string,
    @Body() body: CreatePostCommentDto,
  ) {
    return this.social.createPostComment(req.user!.id, postId, body.text);
  }

  @Post('follow/:userId')
  follow(@Req() req: Request, @Param('userId') userId: string) {
    return this.social.follow(req.user!.id, userId);
  }

  @Delete('follow/:userId')
  unfollow(@Req() req: Request, @Param('userId') userId: string) {
    return this.social.unfollow(req.user!.id, userId);
  }
}
