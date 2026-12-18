import bcrypt from 'bcrypt';
import Admin from '../models/Admin';

const seedAdmin = async (): Promise<void> => {
  try {
    const email = (process.env.ADMIN_EMAIL || 'admin@jobportal.com').trim().toLowerCase();
    const existingAdmin = await Admin.findOne({ email });

    if (existingAdmin) {
      return;
    }

    const hashedPassword = await bcrypt.hash(process.env.ADMIN_PASSWORD || 'Admin@12345', 10);
    await Admin.create({
      userName: process.env.ADMIN_USERNAME || 'Admin',
      email,
      password: hashedPassword,
      role: 'superadmin',
    });

    console.log(`Default admin account created for ${email}`);
  } catch (error) {
    console.error('Failed to seed default admin:', error);
  }
};

export default seedAdmin;
