import { ContentPriority, EventState, MembershipStatus, RoleName } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

function isStoredAnnouncementImage(value: unknown) {
  return typeof value === 'string' && /^\/api\/v1\/media\/announcements\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(value);
}

export class CreateAnnouncementDto {
  @IsString() @Length(3, 160) title!: string;
  @IsString() @Length(1, 20000) body!: string;
  @IsOptional()
  @ValidateIf((_object, value) => value !== null && !isStoredAnnouncementImage(value))
  @IsUrl({ require_tld: false })
  imageUrl?: string | null;
  @IsOptional() @IsBoolean() pinned?: boolean;
  @IsOptional() @IsEnum(ContentPriority) priority?: ContentPriority;
  @IsOptional() @IsIn(['ALL', 'VERIFIED', 'STUDENT', 'MODERATOR', 'ADMIN']) targetAudience?: string;
}

export class UpdateAnnouncementDto {
  @IsOptional() @IsString() @Length(3, 160) title?: string;
  @IsOptional() @IsString() @Length(1, 20000) body?: string;
  @IsOptional()
  @ValidateIf((_object, value) => value !== null && !isStoredAnnouncementImage(value))
  @IsUrl({ require_tld: false })
  imageUrl?: string | null;
  @IsOptional() @IsBoolean() pinned?: boolean;
  @IsOptional() @IsEnum(ContentPriority) priority?: ContentPriority;
  @IsOptional() @IsIn(['ALL', 'VERIFIED', 'STUDENT', 'MODERATOR', 'ADMIN']) targetAudience?: string;
}

export class CreateEventDto {
  @IsString() @Length(3, 160) title!: string;
  @IsString() @Length(1, 20000) description!: string;
  @IsOptional() @IsString() @Length(1, 200) venue?: string;
  @IsOptional() @IsUrl({ require_tld: false }) posterUrl?: string;
  @IsDateString() startsAt!: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsDateString() registrationDeadline?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100000) capacity?: number;
  @IsOptional() @IsString() categoryId?: string;
}

export class UpdateEventDto {
  @IsOptional() @IsString() @Length(3, 160) title?: string;
  @IsOptional() @IsString() @Length(1, 20000) description?: string;
  @IsOptional() @IsString() @Length(1, 200) venue?: string;
  @IsOptional() @IsUrl({ require_tld: false }) posterUrl?: string;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsDateString() registrationDeadline?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100000) capacity?: number;
  @IsOptional() @IsString() categoryId?: string;
}

export class EventStateDto {
  @IsEnum(EventState) state!: EventState;
}

export class EventCategoryDto {
  @IsString() @Length(2, 80) name!: string;
}

export class AnnouncementScheduleDto {
  @IsOptional() @IsDateString() scheduledAt?: string;
}

export class MembershipDto {
  @IsEnum(MembershipStatus) status!: MembershipStatus;
}

export class RoleDto {
  @IsEnum(RoleName) role!: RoleName;
}

export class BroadcastDto {
  @IsString() @Length(3, 120) title!: string;
  @IsString() @Length(1, 1000) body!: string;
  @IsOptional() @IsString() audience?: string;
}
