"""Gör signeringscertifikatet av nyckeln. Allt i det är fast, så samma nyckel ger alltid exakt
samma certifikat. Det kräver Android för att en ny APK ska räknas som en uppdatering. Ändra inget här.

Kör: python3 signeringscert.py nyckel.pk8 cert.pem
"""
import sys
from datetime import datetime
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.x509.oid import NameOID

with open(sys.argv[1], 'rb') as f:
    key = serialization.load_der_private_key(f.read(), None)
name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'Pluggvan')])
cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
        .serial_number(1).not_valid_before(datetime(2026, 1, 1)).not_valid_after(datetime(2076, 1, 1))
        .sign(key, hashes.SHA256()))
with open(sys.argv[2], 'wb') as f:
    f.write(cert.public_bytes(serialization.Encoding.PEM))
