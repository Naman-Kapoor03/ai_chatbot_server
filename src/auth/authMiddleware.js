import jwt from 'jsonwebtoken';

export const authenticateUser = (req, res, next) => {
    const auth = req.headers.authorization;
    if (!auth) return res.status(401).json({ message: 'no authorization header' });

    const token = auth.split(' ')[1];
    if (!token) return res.status(401).json({ message: 'malformed authorization header' });

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        return res.status(401).json({ message: 'invalid token' });
    }
};

export const checkPermissions = (req, res, next) => {
    const role = req.user?.role;
    const { action } = req.body;

    if (!role) return res.status(403).json({ message: 'role missing' });

    if (action === 'delete') {
        return res.status(403).json({ message: 'forbidden: delete action is not allowed' });
    }

    if (role !== 'admin' && action === 'update') {
        return res.status(403).json({
            message: 'forbidden: update action requires admin role'
        });
    }

    next();
};