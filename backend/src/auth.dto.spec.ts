import { validate } from 'class-validator';
import { LoginDto, RegisterDto } from './auth.dto';

function validTestPassword() {
  return 'A1'.repeat(4);
}

function registrationWithPassword(password: string) {
  return Object.assign(new RegisterDto(), {
    email: 'student@example.invalid',
    username: 'test_student',
    password,
    displayName: 'Student One',
  });
}

describe('RegisterDto password policy', () => {
  it('accepts 8-character passwords containing letters and numbers only', async () => {
    const errors = await validate(registrationWithPassword(validTestPassword()));

    expect(errors).toHaveLength(0);
  });

  it.each([
    ['too short', validTestPassword().slice(0, 7)],
    ['letters only', 'Letters'.repeat(2)],
    ['numbers only', '12'.repeat(4)],
    ['non-alphanumeric characters', `${validTestPassword().slice(0, 7)}!`],
  ])('rejects passwords that are %s', async (_reason, password) => {
    const errors = await validate(registrationWithPassword(password));

    expect(errors.map(error => error.property)).toContain('password');
  });
});

describe('LoginDto identifiers', () => {
  it('accepts username and password for mobile sign-in', async () => {
    const body = Object.assign(new LoginDto(), {
      username: 'test_student',
      password: validTestPassword(),
    });

    await expect(validate(body)).resolves.toHaveLength(0);
  });

  it('continues to accept email and password for existing clients', async () => {
    const body = Object.assign(new LoginDto(), {
      email: 'admin@example.invalid',
      password: validTestPassword(),
    });

    await expect(validate(body)).resolves.toHaveLength(0);
  });

  it('requires a username or email identifier', async () => {
    const body = Object.assign(new LoginDto(), { password: validTestPassword() });

    const errors = await validate(body);
    expect(errors.map(error => error.property)).toEqual(expect.arrayContaining(['username', 'email']));
  });
});
