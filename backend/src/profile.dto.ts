import { IsArray, IsOptional, IsString, IsUrl, Length, MaxLength, ArrayMaxSize, IsBoolean, Matches } from 'class-validator';

export class UpdateProfileDto {
  @IsOptional() @IsString() @Length(2, 80) displayName?: string;
  @IsOptional() @IsString() @MaxLength(500) bio?: string;
  @IsOptional() @IsString() @MaxLength(30) @Matches(/^$|^[A-Za-z0-9._]+$/) instagramHandle?: string;
  @IsOptional() @IsString() @MaxLength(30) @Matches(/^$|^[A-Za-z0-9._]+$/) tiktokHandle?: string;
  @IsOptional() @IsString() @MaxLength(120) course?: string;
  @IsOptional() @IsString() @MaxLength(60) academicYear?: string;
  @IsOptional() @IsUrl({ require_tld: false }) avatarUrl?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) interests?: string[];
  @IsOptional() @IsBoolean() isDiscoverable?: boolean;
}

export class ChangePasswordDto {
  @IsString() @Length(1, 200) currentPassword!: string;
  @IsString() @Length(8, 200) @Matches(/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]+$/) newPassword!: string;
}
