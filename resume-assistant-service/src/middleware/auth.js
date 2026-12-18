const jwt = require('jsonwebtoken');

const readToken = (req, res) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ message: 'Unauthorized: No token provided' });
        return null;
    }

    try {
        return jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET || 'secretkey');
    } catch (error) {
        res.status(401).json({ message: 'Unauthorized: Invalid token' });
        return null;
    }
};

const requireJobSeeker = (req, res, next) => {
    const decoded = readToken(req, res);
    if (!decoded) {
        return;
    }

    if (decoded.userType !== 'job_seeker' || !decoded.userId) {
        return res.status(403).json({ message: 'Only job seekers can use the resume assistant' });
    }

    req.user = decoded;
    return next();
};

const requireAdmin = (req, res, next) => {
    const decoded = readToken(req, res);
    if (!decoded) {
        return;
    }

    if (decoded.userType !== 'admin' || !decoded.adminId) {
        return res.status(403).json({ message: 'Forbidden: Admin access required' });
    }

    req.admin = decoded;
    return next();
};

module.exports = {
    requireJobSeeker,
    requireAdmin,
};
