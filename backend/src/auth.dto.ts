import { IsEmail, IsOptional, IsString, Length, Matches, MinLength, ValidateIf } from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @Length(3, 32)
  @Matches(/^[a-zA-Z0-9._-]+$/)
  username!: string;

  @IsString()
  @Length(8, 200)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]+$/)
  password!: string;

  @IsString()
  @Length(2, 80)
  displayName!: string;

  @IsOptional()
  @IsString()
  @Length(2, 120)
  course?: string;
}

export class LoginDto {
  @ValidateIf((body: LoginDto) => !body.email || Boolean(body.username))
  @IsString()
  @Length(3, 32)
  @Matches(/^[a-zA-Z0-9._-]+$/)
  username?: string;

  @ValidateIf((body: LoginDto) => !body.username || Boolean(body.email))
  @IsEmail()
  email?: string;

  @IsString()
  @MinLength(1)
  password!: string;
}

export class RefreshDto {
  @IsString()
  @MinLength(20)
  refreshToken!: string;
}
